const express = require("express");
const cors = require("cors");
const { SerialPort, ReadlineParser } = require("serialport");
const path = require("path");
const app = express();
const PORT = 3000;
const XLSX = require("xlsx");
const fs = require("fs");
const mongoose = require("mongoose");
const connectDB = async () => {
  try {
    console.log(
      "Attempting to connect to MongoDB at mongodb://127.0.0.1:27017/cansatDB"
    );
    await mongoose.connect("mongodb://127.0.0.1:27017/cansatDB");
    console.log("Connected to MongoDB database");
    mongoose.connection.on("error", (err) => {
      console.error("MongoDB connection error:", err);
    });
    mongoose.connection.on("disconnected", () => {
      console.log("MongoDB disconnected");
    });
    mongoose.connection.on("reconnected", () => {
      console.log("MongoDB reconnected");
    });
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    console.error("Error details:", err);
    console.log("Continuing with dummy data mode only...");
  }
};
connectDB();
// 1. Update DB schema to match csvFields (remove obsolete, add new fields)
const telemetrySchema = new mongoose.Schema({
  timestamp: String,
  lat: String,
  long: String,
  navicLat: String, // NAVIC latitude
  navicLong: String, // NAVIC longitude
  avgVel: String,
  gyroSpinRate: String,
  gyroDirection: String,
  gyroWheelDirection: String,
  gyroX: String,
  gyroY: String,
  gyroZ: String,
  accelerometerX: String,
  accelerometerY: String,
  accelerometerZ: String,
  altitude: String,
  temperature: String,
  pressure: String,
  voltage: String,
  sent: String,
  received: String,
  state: String,
  created_at: { type: Date, default: Date.now },
});
const Telemetry = mongoose.model("Telemetry", telemetrySchema);
const filePath = "./cansat_telemetry.xlsx";
// 2. Ensure headers for Excel exactly match csvFields (order & names)
const csvFields = [
  "timestamp",
  "lat",
  "long",
  "navicLat", // Add NAVIC latitude
  "navicLong", // Add NAVIC longitude
  "avgVel",
  "gyroSpinRate",
  "gyroDirection",
  "gyroWheelDirection",
  "gyroX",
  "gyroY",
  "gyroZ",
  "accelerometerX",
  "accelerometerY",
  "accelerometerZ",
  "altitude",
  "temperature",
  "pressure",
  "voltage",
  "sent",
  "received",
  "state",
];
const headers = [
  "timestamp",
  "lat",
  "long",
  "navicLat", // Add NAVIC latitude
  "navicLong", // Add NAVIC longitude
  "avgVel",
  "gyroSpinRate",
  "gyroDirection",
  "gyroWheelDirection",
  "gyroX",
  "gyroY",
  "gyroZ",
  "accelerometerX",
  "accelerometerY",
  "accelerometerZ",
  "altitude",
  "temperature",
  "pressure",
  "voltage",
  "sent",
  "received",
  "state",
];
const writeToExcel = (data, retries = 5) => {
  let wb;
  let ws;
  try {
    wb = XLSX.readFile(filePath);
    ws = wb.Sheets[wb.SheetNames[0]];
  } catch (error) {
    wb = XLSX.utils.book_new();
    ws = XLSX.utils.aoa_to_sheet([headers]);
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  }
  XLSX.utils.sheet_add_aoa(ws, data, { origin: -1 });
  const wsCols = headers.map((header, index) => {
    const maxLength = Math.max(
      header.length,
      ...data.map((row) => (row[index] ? row[index].toString().length : 0))
    );
    return { wch: maxLength + 2 };
  });
  ws["!cols"] = wsCols;
  const writeFile = () => {
    try {
      XLSX.writeFile(wb, filePath);
    } catch (error) {
      if (error.code === "EBUSY" && retries > 0) {
        console.warn(`File is busy, retrying... (${retries} retries left)`);
        setTimeout(() => writeToExcel(data, retries - 1), 1000);
      } else {
        console.error("Error writing to file:", error);
      }
    }
  };
  writeFile();
};
const saveToDatabase = async (data) => {
  try {
    console.log("MongoDB connection state:", mongoose.connection.readyState);
    if (mongoose.connection.readyState === 2) {
      console.log("MongoDB still connecting, waiting 1 second...");
      await new Promise((resolve) => setTimeout(resolve, 1000));
      console.log(
        "MongoDB connection state after wait:",
        mongoose.connection.readyState
      );
    }
    if (mongoose.connection.readyState !== 1) {
      console.log("MongoDB not connected, skipping database save");
      return;
    }
    const telemetryEntry = new Telemetry(data);
    const savedEntry = await telemetryEntry.save();
    console.log(`Data saved to database with ID: ${savedEntry._id}`);
  } catch (err) {
    console.error("Error inserting data into database:", err.message);
    console.error("Error details:", err);
  }
};
app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "http://localhost:5174",
      "http://localhost:8080",
      "http://localhost:3000",
    ],
    credentials: true,
  })
);
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use(express.static(path.join(__dirname)));
// Serve built frontend if available (vite build outputs to dist)
app.use(express.static(path.join(__dirname, "../frontend/dist")));
let cansatTelemetry = {};
let useDummyData = false;
let clients = [];
let isTelemetryActive = false;
let telemetryInterval = null;
let serialPort;
let comAvailable = false;
let groundStationSentCount = 0;
let groundStationReceivedCount = 0;
// let launchStartTime = null;
// --- State variables (for packet counters and physics simulation) ---
let launchStartTime = null;
let packetCounter = 0;
let setTimeResetCount = 0; // New counter for set_time_0
// Add NAVIC variables
let navicStartTime = null;
const NAVIC_HOLD_DURATION = 40000; // 40 seconds in milliseconds
const NAVIC_LAT_DEFAULT = "26.970333";
const NAVIC_LONG_DEFAULT = "84.553806";
// Persistent state for the physical orientation simulation
const simState = {
  pitch: 90.0, // degrees, starts vertical
  roll: 0.0, // degrees
  yaw: 0.0, // degrees, compass heading
  // Rotational velocities in degrees per second
  velPitch: 0.0,
  velRoll: 0.0,
  velYaw: 0.0,
  // Flag to initialize the tumbling phase once
  tumblingInitialized: false,
};
// State mapping from numbers to text
const stateMapping = {
  1: "LAUNCH PAD",
  2: "ASCENT",
  3: "CANSAT DEPLOY",
  4: "DESCENT",
  5: "PARACHUTE_RELEASE",
  6: "LANDED",
};
// Function to convert numeric state to text for storage
const convertStateToTextForStorage = (state) => {
  // If state is already text, return as is
  if (typeof state === "string") {
    return state;
  }
  // If state is a number, convert to text
  if (typeof state === "number") {
    return stateMapping[state] || state;
  }
  // For any other type, convert to string and return
  return String(state);
};
// --- Flight & Physical Constants ---
const APOGEE_METERS = 1000;
const TOTAL_FLIGHT_SECONDS = 240;
const TIME_TO_APOGEE_SECONDS = 20;
const LAUNCH_IGNITION_SECONDS = 2;
const GRAVITY = 9.81; // m/s^2
function worldToBody(vector, pitchDeg, rollDeg, yawDeg) {
  const p = pitchDeg * (Math.PI / 180);
  const r = rollDeg * (Math.PI / 180);
  const y = yawDeg * (Math.PI / 180);
  const cosP = Math.cos(p);
  const sinP = Math.sin(p);
  const cosR = Math.cos(r);
  const sinR = Math.sin(r);
  const cosY = Math.cos(y);
  const sinY = Math.sin(y);
  // Rotation matrix for ZYX Euler angles (World to Body)
  const bodyX =
    cosP * cosY * vector.x + cosP * sinY * vector.y - sinP * vector.z;
  const bodyY =
    (sinR * sinP * cosY - cosR * sinY) * vector.x +
    (sinR * sinP * sinY + cosR * cosY) * vector.y +
    sinR * cosP * vector.z;
  const bodyZ =
    (cosR * sinP * cosY + sinR * sinY) * vector.x +
    (cosR * sinP * sinY - sinR * cosY) * vector.y +
    cosR * cosP * vector.z;
  return { x: bodyX, y: bodyY, z: bodyZ };
}
/* 
// Commented out for disabling dummy data generation (re-enable by uncommenting)
const generateCansatData = () => {
  if (!launchStartTime) {
    launchStartTime = Date.now();
    navicStartTime = Date.now(); // Start NAVIC timer when data generation begins
  }
  const currentTime = Date.now();
  const elapsedSeconds = (currentTime - launchStartTime) / 1000;
  const navicElapsedMs = currentTime - navicStartTime;
  // Determine NAVIC values
  let navicLat, navicLong;
  if (navicElapsedMs < NAVIC_HOLD_DURATION) {
    // Send "0.00" for first 40 seconds
    navicLat = "0.00";
    navicLong = "0.00";
  } else {
    // Send hardcoded values after 40 seconds
    navicLat = NAVIC_LAT_DEFAULT;
    navicLong = NAVIC_LONG_DEFAULT;
  }
  const flightTime = Math.min(elapsedSeconds, TOTAL_FLIGHT_SECONDS);
  let altitude = 0,
    velocity = 0,
    acceleration = 0;
  let physicalFlightState = "LAUNCH_PAD";
  if (
    flightTime > LAUNCH_IGNITION_SECONDS &&
    flightTime <= TIME_TO_APOGEE_SECONDS
  ) {
    physicalFlightState = "ASCENT";
    const ascentProgress =
      (flightTime - LAUNCH_IGNITION_SECONDS) /
      (TIME_TO_APOGEE_SECONDS - LAUNCH_IGNITION_SECONDS);
    altitude = APOGEE_METERS * (1 - Math.cos((ascentProgress * Math.PI) / 2));
    velocity =
      ((APOGEE_METERS * Math.PI) /
        (2 * (TIME_TO_APOGEE_SECONDS - LAUNCH_IGNITION_SECONDS))) *
      Math.sin((ascentProgress * Math.PI) / 2);
    acceleration =
      ((APOGEE_METERS * Math.pow(Math.PI, 2)) /
        (4 * Math.pow(TIME_TO_APOGEE_SECONDS - LAUNCH_IGNITION_SECONDS, 2))) *
      Math.cos((ascentProgress * Math.PI) / 2);
  } else if (flightTime > TIME_TO_APOGEE_SECONDS) {
    const descentDuration = TOTAL_FLIGHT_SECONDS - TIME_TO_APOGEE_SECONDS;
    const descentProgress =
      (flightTime - TIME_TO_APOGEE_SECONDS) / descentDuration;
    if (descentProgress < 1.0) {
      physicalFlightState = "DESCENT";
      altitude = APOGEE_METERS * (1 - descentProgress);
      velocity = -APOGEE_METERS / descentDuration;
      acceleration = 0;
    } else {
      physicalFlightState = "LANDED";
      altitude = 0;
      velocity = 0;
      acceleration = 0;
    }
  }
  // IMU simulation
  if (physicalFlightState === "ASCENT") {
    simState.tumblingInitialized = false;
    simState.velPitch =
      -80 / (TIME_TO_APOGEE_SECONDS - LAUNCH_IGNITION_SECONDS);
    simState.velRoll = 1.0 * Math.cos(flightTime * 0.5);
    simState.velYaw = 360;
  } else if (physicalFlightState === "DESCENT") {
    if (flightTime < TIME_TO_APOGEE_SECONDS + 8) {
      if (!simState.tumblingInitialized) {
        simState.velPitch = (Math.random() - 0.5) * 200;
        simState.velRoll = (Math.random() - 0.5) * 200;
        simState.velYaw = (Math.random() - 0.5) * 40;
        simState.tumblingInitialized = true;
      }
      simState.velPitch *= 0.95;
      simState.velRoll *= 0.95;
      simState.velYaw *= 0.98;
    } else {
      const swayMagnitude = 5.0;
      const swayFrequency = 0.8;
      simState.velPitch = swayMagnitude * Math.cos(flightTime * swayFrequency);
      simState.velRoll = swayMagnitude * Math.sin(flightTime * swayFrequency);
      simState.velYaw *= 0.95;
    }
  } else {
    simState.velPitch = 0;
    simState.velRoll = 0;
    simState.velYaw = 0;
  }
  simState.pitch += simState.velPitch;
  simState.roll += simState.velRoll;
  simState.yaw += simState.velYaw;
  let gyroX = simState.velRoll + (Math.random() - 0.5) * 0.5;
  let gyroY = simState.velPitch + (Math.random() - 0.5) * 0.5;
  let gyroZ = simState.velYaw + (Math.random() - 0.5) * 0.5;
  const netWorldForce = { x: 0, y: 0, z: acceleration - GRAVITY };
  const bodyAccel = worldToBody(
    netWorldForce,
    simState.pitch,
    simState.roll,
    simState.yaw
  );
  const accelNoise = 0.2;
  const accelerometerX = bodyAccel.x + (Math.random() - 0.5) * accelNoise;
  const accelerometerY = bodyAccel.y + (Math.random() - 0.5) * accelNoise;
  const accelerometerZ = bodyAccel.z + (Math.random() - 0.5) * accelNoise;
  const baseTemp = 30;
  const currentTemp =
    baseTemp - 6.5 * (altitude / 1000) + (Math.random() - 0.5);
  const tempKelvin = 273.15 + currentTemp;
  const seaLevelPressure = 1013.25;
  const currentPressure =
    seaLevelPressure *
    Math.exp((-9.81 * 0.0289644 * altitude) / (8.3144598 * tempKelvin));
  const driftTime = Math.max(0, flightTime - TIME_TO_APOGEE_SECONDS);
  const latDrift =
    (driftTime / (TOTAL_FLIGHT_SECONDS - TIME_TO_APOGEE_SECONDS)) * 0.25;
  const longDrift =
    (driftTime / (TOTAL_FLIGHT_SECONDS - TIME_TO_APOGEE_SECONDS)) * 0.25;
  let gForce = acceleration / 9.81;
  if (physicalFlightState === "LANDED" && flightTime >= TOTAL_FLIGHT_SECONDS) {
    gForce = -3.0;
  }
  if (Math.random() < 0.1) {
    packetCounter++;
  } else if (Math.random() < 0.03) {
    packetCounter++;
  }
  let state = 1;
  if (flightTime < 10) state = 1;
  else if (flightTime < 192) state = 2;
  else if (flightTime < 200) state = 3;
  else if (flightTime < 232) state = 4;
  else if (flightTime < 236) state = 5;
  else state = 6;
  // For gyroDirection (0 = clockwise, 1 = anti clockwise)
  const gyroDirectionCode = Math.round(Math.random());
  // For gyroWheelDirection (00, 01, 10, 11)
  const gyroWheelCodes = ["00", "01", "10", "11"];
  const gyroWheelDirectionCode = gyroWheelCodes[Math.floor(Math.random() * 4)];
  return {
    timestamp: new Date().toISOString(),
    lat: (26.720333 + latDrift).toFixed(6),
    long: (84.303806 + longDrift).toFixed(6),
    navicLat: navicLat, // Add NAVIC latitude
    navicLong: navicLong, // Add NAVIC longitude
    avgVel: velocity.toFixed(2),
    gyroSpinRate: (Math.abs(gyroZ) + Math.random() * 5).toFixed(2),
    gyroDirection: gyroDirectionCode, // 0 or 1
    gyroWheelDirection: gyroWheelDirectionCode, // '00' etc
    gyroX: gyroX.toFixed(2),
    gyroY: gyroY.toFixed(2),
    gyroZ: gyroZ.toFixed(2),
    accelerometerX: accelerometerX.toFixed(2),
    accelerometerY: accelerometerY.toFixed(2),
    accelerometerZ: accelerometerZ.toFixed(2),
    altitude: Math.max(0, altitude).toFixed(2),
    temperature: currentTemp.toFixed(2),
    pressure: currentPressure.toFixed(2),
    voltage: (11.8 + Math.random() * 0.4 - 0.2).toFixed(2),
    sent: setTimeResetCount, // Show persistent set_time_0 count
    received: groundStationReceivedCount, // For dummy data, use the current received count
    state: state,
  };
};
*/
const parseTelemetryData = (dataString) => {
  // First, try to parse as JSON (for labelled data)
  try {
    const jsonData = JSON.parse(dataString);
    // Optional: Add a check to ensure it has some expected properties
    if (jsonData && typeof jsonData === "object" && jsonData.timestamp) {
      return jsonData;
    }
  } catch (e) {
    // Not a JSON object, so we'll try parsing as CSV/raw
  }
  // Clean the data string
  let cleanDataString = dataString.trim();
  // If it's a single value (not comma-separated), log it and return null
  if (!cleanDataString.includes(",")) {
    console.warn(`Received non-CSV data: ${cleanDataString}`);
    return null;
  }
  // Handle case where data starts with a comma
  if (cleanDataString.startsWith(",")) {
    cleanDataString = cleanDataString.substring(1);
    console.log(
      `Data started with comma, removed leading comma: ${cleanDataString}`
    );
  }
  // Fallback to parsing as a comma-separated string (for raw data)
  try {
    const values = cleanDataString.split(",");
    console.log(
      `Parsing CSV data with ${values.length} values: ${cleanDataString}`
    );
    // Handle case where we receive fewer values than expected
    // This can happen if some fields are missing or combined
    if (values.length < csvFields.length) {
      console.warn(
        `Received data has ${values.length} values, but expected ${csvFields.length}. Attempting to parse with available data.`
      );
      // Create data object with available values
      const data = {};
      csvFields.forEach((field, index) => {
        data[field] = index < values.length ? values[index].trim() : null;
      });
      return data;
    }
    if (values.length > csvFields.length) {
      console.warn(
        `Received data has ${values.length} values, but expected ${csvFields.length}. Data: ${cleanDataString}`
      );
      // Still try to parse with the expected number of fields
      const data = {};
      csvFields.forEach((field, index) => {
        data[field] = index < values.length ? values[index].trim() : null;
      });
      return data;
    }
    const data = {};
    csvFields.forEach((field, index) => {
      data[field] = values[index].trim();
    });
    return data;
  } catch (error) {
    console.error("Error parsing comma-separated data:", error);
    return null;
  }
};
function connectToPort(portPath, res = null) {
  // Close existing port if open
  if (serialPort && serialPort.isOpen) {
    serialPort.close((err) => {
      if (err) {
        console.error("Error closing previous serial port:", err.message);
      }
      proceedToConnect();
    });
  } else {
    proceedToConnect();
  }
  function proceedToConnect() {
    try {
      serialPort = new SerialPort(
        { path: portPath, baudRate: 57600 },
        (err) => {
          if (err) {
            console.error("Error opening serial port:", err.message);
            comAvailable = false;
            if (res) {
              return res.status(500).json({
                success: false,
                message: "Failed to open serial port.",
              });
            } else {
              console.log("Failed to auto-connect to serial port.");
              // switchToDummyData(); // Commented out for disabling dummy data
            }
            return;
          }
          console.log(`Serial port opened: ${portPath}`);
          comAvailable = true;
          useDummyData = false;
          const parser = serialPort.pipe(
            new ReadlineParser({ delimiter: "\n" })
          );
          parser.on("data", (data) => {
            try {
              console.log("Raw data received from serial port:", data);
              if (!isTelemetryActive) {
                console.log("Telemetry is stopped, ignoring serial data");
                return;
              }
              const parsedData = parseTelemetryData(data);
              if (parsedData) {
                // Ignore the sent and received values from the transmitter
                // Always use our locally calculated sent and received counts
                const telemetryWithCorrectedCounters = {
                  ...parsedData,
                  sent: groundStationSentCount, // Always use our local sent count
                  received: groundStationReceivedCount, // Always use our local received count
                };
                cansatTelemetry = {
                  ...cansatTelemetry,
                  ...telemetryWithCorrectedCounters,
                };
                console.log("Cansat Telemetry (CSV):", cansatTelemetry);
                // Increment received count BEFORE processing and broadcasting telemetry data
                groundStationReceivedCount++;
                // Convert state to text for storage only
                const dataForStorage = {
                  ...cansatTelemetry,
                  state: convertStateToTextForStorage(cansatTelemetry.state),
                };
                const newRow = csvFields.map((field) => dataForStorage[field]);
                writeToExcel([newRow]);
                saveToDatabase(dataForStorage);
                broadcastTelemetry();
              } else {
                console.warn("Failed to parse CSV data:", data);
              }
            } catch (err) {
              console.error("Error processing CSV data:", data, err);
            }
          });
          serialPort.on("error", (err) => {
            console.error("Serial port error:", err.message);
            // switchToDummyData(); // Commented out for disabling dummy data
          });
          serialPort.on("close", () => {
            console.warn("Serial port closed");
            // switchToDummyData(); // Commented out for disabling dummy data
          });
          if (telemetryInterval) {
            clearInterval(telemetryInterval);
            telemetryInterval = null;
          }
          if (res) {
            res.json({
              success: true,
              message: `Connected to ${portPath}`,
            });
          } else {
            console.log(`Auto-connected to ${portPath}`);
          }
        }
      );
    } catch (err) {
      console.error("Error initializing SerialPort:", err.message);
      if (res) {
        res.status(500).json({
          success: false,
          message: "Failed to initialize serial port.",
        });
      } else {
        console.log("Failed to auto-initialize serial port.");
        // switchToDummyData(); // Commented out for disabling dummy data
      }
    }
  }
}
const startTelemetry = () => {
  isTelemetryActive = true;
  console.log("Telemetry started — waiting for COM port data...");

  // Auto-connect if not already connected
  if (!serialPort || !serialPort.isOpen) {
    SerialPort.list().then((ports) => {
      const target =
        ports.find((p) => p.path === "COM11") ||
        ports.find((p) => p.path === "COM5") ||
        ports.find(
          (p) =>
            p.manufacturer?.toLowerCase().includes("arduino") ||
            p.manufacturer?.toLowerCase().includes("wch")
        );
      if (target) {
        connectToPort(target.path);
      } else {
        console.warn("No COM port found. Telemetry active but no data source.");
      }
    });
  }
};
app.post("/start-telemetry", (req, res) => {
  startTelemetry();
  res.json({ success: true, message: "Telemetry started" });
});
/* 
// Commented out for disabling dummy data generation (re-enable by uncommenting)
const promptForDummyData = () => {
  console.log("No data from COM port. Do you want to use dummy data? (y/n)");
  process.stdin.resume();
  process.stdin.once("data", (data) => {
    const answer = data.toString().trim().toLowerCase();
    if (answer === "y") {
      switchToDummyData();
    } else {
      console.log("Dummy data not enabled. Telemetry will not be generated.");
    }
    process.stdin.pause();
  });
};
const switchToDummyData = () => {
  if (!useDummyData) {
    console.log("Switching to dummy data mode");
    useDummyData = true;
    launchStartTime = null;
    // Initialize NAVIC timer when switching to dummy data
    if (!navicStartTime) {
      navicStartTime = Date.now();
    }
    // Reset received count when switching to dummy data
    groundStationReceivedCount = 1;
    // Don't generate initial dummy data, let the interval generate the first packet
    // This ensures the first packet is properly counted as packet #1
    startTelemetryGeneration();
  }
};
const startTelemetryGeneration = () => {
  if (telemetryInterval) {
    clearInterval(telemetryInterval);
  }
  telemetryInterval = setInterval(() => {
    if (useDummyData && isTelemetryActive) {
      // Increment received count BEFORE generating and broadcasting telemetry data
      groundStationReceivedCount++;
      let dummyData = generateCansatData();
      // For dummy data, use our local counters instead of the generated ones
      const telemetryWithCorrectedCounters = {
        ...dummyData,
        sent: groundStationSentCount, // Always use our local sent count
        received: groundStationReceivedCount, // Always use our local received count
      };
      console.log(
        `Dummy data sent: ${telemetryWithCorrectedCounters.sent}, received: ${telemetryWithCorrectedCounters.received}`
      );
      cansatTelemetry = telemetryWithCorrectedCounters;
      // Convert state to text for storage only
      const dataForStorage = {
        ...cansatTelemetry,
        state: convertStateToTextForStorage(cansatTelemetry.state),
      };
      const newRow = csvFields.map((field) => dataForStorage[field]);
      writeToExcel([newRow]);
      saveToDatabase(dataForStorage);
      broadcastTelemetry();
      console.log("Generated new dummy data:", cansatTelemetry);
    }
  }, 2000);
};
*/
const stopTelemetryGeneration = () => {
  if (telemetryInterval) {
    clearInterval(telemetryInterval);
    telemetryInterval = null;
  }
};
const broadcastTelemetry = () => {
  const data = `data: ${JSON.stringify({ telemetry: cansatTelemetry })}\n\n`;
  console.log(`Broadcasting telemetry to ${clients.length} clients`);
  clients.forEach((client, index) => {
    try {
      client.write(data);
      console.log(`Data sent to client ${index}`);
    } catch (err) {
      console.error(`Error sending data to client ${index}:`, err.message);
    }
  });
};
app.get("/telemetry-stream/cansat", (req, res) => {
  console.log("New SSE client connected");
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "http://localhost:5173");
  clients.push(res);
  console.log(`Client added. Total clients: ${clients.length}`);
  res.write(`data: ${JSON.stringify({ telemetry: cansatTelemetry })}\n\n`);
  req.on("close", () => {
    console.log("SSE client disconnected");
    clients = clients.filter((client) => client !== res);
    console.log(`Client removed. Total clients: ${clients.length}`);
  });
});
app.use(express.json());
app.post("/telemetry", (req, res) => {
  try {
    console.log("Received data:", req.body);
    const telemetryData = req.body;
    res.send("Data received");
  } catch (error) {
    console.error("Error:", error);
    res.status(400).send("Invalid JSON");
  }
});
app.use(express.static(path.join(__dirname, "../frontend/build")));
app.get("/api/telemetry", async (req, res) => {
  try {
    const rows = await Telemetry.find().sort({ created_at: -1 }).limit(100);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch telemetry" });
  }
});
app.delete("/api/telemetry", async (req, res) => {
  try {
    await Telemetry.deleteMany({});
    res.json({ message: "All telemetry deleted" });
  } catch (err) {
    res.status(500).json({ error: "Failed to delete telemetry" });
  }
});
app.get("/api/telemetry/export", async (req, res) => {
  try {
    const telemetryData = await Telemetry.find().sort({ created_at: -1 });
    let csvContent = csvFields.join(",") + "\n";
    telemetryData.forEach((entry) => {
      const row = csvFields.map((field) => entry[field] || "").join(",");
      csvContent += row + "\n";
    });
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="telemetry_data.csv"'
    );
    res.setHeader("Content-Type", "text/csv");
    res.status(200).send(csvContent);
  } catch (err) {
    res.status(500).json({ error: "Failed to export telemetry data" });
  }
});
app.get("/api/com-ports", (req, res) => {
  SerialPort.list()
    .then((ports) => {
      res.json(
        ports.map((p) => ({
          path: p.path,
          manufacturer: p.manufacturer || "Unknown",
        }))
      );
    })
    .catch((err) => {
      console.error("Error listing COM ports:", err);
      res.status(500).json({ error: "Failed to list COM ports" });
    });
});
app.post("/api/connect-port", (req, res) => {
  const { path: portPath } = req.body;
  if (!portPath) {
    return res.status(400).json({ error: "Port path is required" });
  }
  connectToPort(portPath, res);
});
// Command handling endpoint
app.post("/command", async (req, res) => {
  try {
    const { command, deleteAll } = req.body;
    console.log(`Received command: ${command}`);
    // Check if this is an internal command
    const isInternalCommand = [
      "set_time_0",
      "stop_telemetry",
      "resume_telemetry",
      "ack_cancel",
    ].includes(command);
    // For set_time_0, we want to send it to the COM port as well as process it internally
    if (command === "set_time_0") {
      // Track if we successfully sent to serial port
      let serialSent = false;
      let serialError = null;
      // Try to send to COM port if available
      if (serialPort && serialPort.isOpen) {
        try {
          // Add a newline character to ensure proper command termination
          const commandWithTerminator = command + "\n";
          // Use a promise to handle the async write operation
          await new Promise((resolve, reject) => {
            serialPort.write(commandWithTerminator, (err) => {
              if (err) {
                console.error(
                  "Error writing set_time_0 to serial port:",
                  err.message
                );
                serialError = err.message;
                reject(err);
              } else {
                console.log("set_time_0 command sent to serial port");
                serialSent = true;
                resolve();
              }
            });
          });
        } catch (writeError) {
          console.error(
            "Failed to send set_time_0 to serial port:",
            writeError.message
          );
          serialError = writeError.message;
        }
      } else {
        console.warn("No serial port available for set_time_0 command");
      }
      // Always increment the sent count whether we sent to serial or not
      groundStationSentCount++;
      // Process internal logic
      // Do not reset setTimeResetCount, only increment it
      setTimeResetCount++;
      launchStartTime = null;
      packetCounter = 0;
      groundStationReceivedCount = 1; // Ensure received counter starts at 1 immediately
      // Immediately update the telemetry object with reset values
      cansatTelemetry.sent = groundStationSentCount;
      cansatTelemetry.received = groundStationReceivedCount;
      let responseMessage = "Time reset to 0, packet counters reset";
      // Handle deleteAll if requested
      if (deleteAll) {
        try {
          // 1) Clear MongoDB collection
          await Telemetry.deleteMany({});
          console.log("All telemetry documents deleted from MongoDB");
          // 2) Reset/Recreate Excel file with headers
          try {
            if (fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }
          } catch (e) {
            console.warn("Failed to remove existing Excel file:", e.message);
          }
          const wb = XLSX.utils.book_new();
          const ws = XLSX.utils.aoa_to_sheet([headers]);
          XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
          XLSX.writeFile(wb, filePath);
          console.log("Excel file reset with headers");
          responseMessage = "Time reset to 0, DB and Excel cleared";
        } catch (e) {
          console.error("Error while clearing DB/Excel:", e);
          responseMessage = "Time reset to 0, but failed to clear DB/Excel";
        }
      }
      console.log("Time reset to 0, packet counters reset");
      // Update the global telemetry object and broadcast to the frontend immediately
      cansatTelemetry = {};
      cansatTelemetry.sent = groundStationSentCount;
      cansatTelemetry.received = groundStationReceivedCount;
      broadcastTelemetry();
      // Send response back to client
      return res.json({
        success: true,
        message: responseMessage,
        sentToSerial: serialSent,
        serialError: serialError,
      });
    }
    // Handle other internal commands
    if (isInternalCommand) {
      // Handle internal commands (except set_time_0 which we already handled)
      let response = { success: true, message: "" };
      switch (command) {
        case "stop_telemetry":
          if (isTelemetryActive) {
            isTelemetryActive = false;
            stopTelemetryGeneration();
            response.message = "Telemetry stopped";
            console.log("Telemetry stopped");
          } else {
            response.message = "Telemetry already stopped";
          }
          break;
        case "resume_telemetry":
          if (!isTelemetryActive) {
            isTelemetryActive = true;
            /* 
            // Commented out for disabling dummy data (re-enable by uncommenting)
            if (useDummyData) {
              startTelemetryGeneration();
            }
            */
            response.message = "Telemetry resumed";
            console.log("Telemetry resumed");
          } else {
            response.message = "Telemetry already active";
          }
          break;
        case "ack_cancel":
          // This is just for incrementing the sent counter
          groundStationSentCount++;
          response.message = "Command acknowledged";
          console.log("ack_cancel command processed");
          // Update the global telemetry object and broadcast to the frontend immediately
          cansatTelemetry.sent = groundStationSentCount;
          broadcastTelemetry();
          break;
        default:
          response.success = false;
          response.message = `Unknown internal command: ${command}`;
          console.log(`Unknown internal command received: ${command}`);
      }
      // Log the command
      console.log(`Command '${command}' executed: ${response.message}`);
      res.json(response);
    } else {
      // This is a command intended for the CanSat device
      if (serialPort && serialPort.isOpen) {
        // Add a newline character to ensure proper command termination
        const commandWithTerminator = command + "\n";
        serialPort.write(commandWithTerminator, (err) => {
          if (err) {
            console.error("Error writing to serial port:", err.message);
            return res.status(500).json({
              success: false,
              message: "Failed to write to serial port.",
            });
          }
          groundStationSentCount++; // Increment on successful write
          console.log(`Command '${command}' written to serial port`);
          res.json({
            success: true,
            message: `Command '${command}' sent to serial port.`,
          });
        });
      } else {
        // In dummy mode, serial port is not open.
        // We still increment the counter to simulate sending the command.
        groundStationSentCount++;
        console.warn(
          `Dummy mode: Command '${command}' received, incrementing sent count.`
        );
        res.json({
          success: true,
          message: "Command acknowledged in dummy mode.",
        });
      }
    }
  } catch (error) {
    console.error("Error handling command:", error);
    res.status(500).json({
      success: false,
      error: "Failed to process command",
    });
  }
});
// Serve map with marker
app.get("/map-with-marker", (req, res) => {
  res.sendFile(path.join(__dirname, "map-with-marker.html"));
});
app.get("/telemetry", (req, res) => {
  res.json({
    cansatTelemetry: cansatTelemetry,
  });
});
// API endpoint to get current telemetry for map updates
app.get("/api/telemetry/current", (req, res) => {
  res.json({
    lat: cansatTelemetry.lat || 26.720333,
    lng: cansatTelemetry.long || 84.303806,
    alt: cansatTelemetry.alt || 0,
    timestamp: cansatTelemetry.timestamp || new Date().toISOString(),
  });
});
// Status endpoint to check telemetry state
app.get("/api/status", (req, res) => {
  res.json({
    isTelemetryActive: isTelemetryActive,
    useDummyData: useDummyData,
    launchStartTime: launchStartTime,
    packetCounter: packetCounter,
    setTimeResetCount: setTimeResetCount,
  });
});
// Catch-all: serve frontend/dist index.html if present; otherwise reply with hint
app.get("*", (req, res) => {
  const distIndex = path.join(__dirname, "../frontend/dist/index.html");
  if (fs.existsSync(distIndex)) {
    return res.sendFile(distIndex);
  }
  res
    .status(200)
    .send(
      "Backend is running. Frontend dev server is typically at http://localhost:5173. Build output not found at frontend/dist."
    );
});
// --- mbtiles-server Integration ---
try {
  const mbtiles = require("mbtiles-server");
  const mbtilesFile = path.join(
    __dirname,
    "..",
    "frontend",
    "public",
    "assets",
    "map.mbtiles"
  );
  if (!fs.existsSync(mbtilesFile)) {
    console.error(`ERROR: MBTiles file not found at "${mbtilesFile}".`);
    console.error(
      "Place the map.mbtiles file in the same directory as server.js or update the path."
    );
  } else {
    app.use("/tiles", mbtiles(mbtilesFile, { format: "png" }));
    console.log(
      `Map tile server running at http://localhost:${PORT}/tiles/{z}/{x}/{y}.png`
    );
    // Health check for tile server
    app.get("/tiles/health", (req, res) => {
      res.status(200).json({ status: "OK", message: "Tile server is running" });
    });
  }
} catch (err) {
  if (err.code === "MODULE_NOT_FOUND") {
    console.warn(
      "Warning: `mbtiles-server` package not found. Install it with: npm install mbtiles-server"
    );
  } else {
    console.error("Error initializing mbtiles-server:", err.message);
  }
}
process.on("SIGINT", () => {
  console.log("Closing database connection...");
  mongoose.connection.close(() => {
    console.log("MongoDB connection closed");
    process.exit(0);
  });
});
app.listen(PORT, () => {
  console.log(`Server running locally on http://localhost:${PORT}`);
});
