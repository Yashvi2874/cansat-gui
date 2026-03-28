// LoRa Transmitter Code for Cansat
// This code runs on the Cansat's LoRa module
// It receives commands from the ground station and sends telemetry data

#include <SPI.h>
#include <LoRa.h>
#include <Wire.h>
#include <Adafruit_Sensor.h>
// Include sensor libraries as needed (example with BMP280 for pressure/temperature)
// #include <Adafruit_BMP280.h>

// LoRa pin definitions (adjust according to your board)
#define LORA_SS   10   // D10
#define LORA_RST  9    // D9
#define LORA_DIO0 2    // D2

// LoRa frequency (must match receiver)
#define LORA_FREQUENCY 433E6  // 433 MHz (Europe/Asia) or 915E6 (North America)

// Packet type identifiers
#define COMMAND_PACKET 0x01
#define TELEMETRY_PACKET 0x02

// Serial communication
#define SERIAL_BAUD 115200

// Sensor simulation variables (replace with actual sensors)
float altitude = 0;
float temperature = 25.0;
float pressure = 1013.25;
float voltage = 12.0;
int packetCounter = 0;

// Timing
unsigned long lastTelemetrySend = 0;
unsigned long telemetryInterval = 2000; // Send telemetry every 2 seconds

// Command buffer
String receivedCommand = "";

void setup() {
  // Initialize serial communication
  Serial.begin(SERIAL_BAUD);
  while (!Serial);
  
  Serial.println("Cansat LoRa Transmitter Initializing...");

  // Setup LoRa module
  LoRa.setPins(LORA_SS, LORA_RST, LORA_DIO0);
  
  if (!LoRa.begin(LORA_FREQUENCY)) {
    Serial.println("LoRa initialization failed!");
    while (1);
  }
  
  Serial.println("LoRa Transmitter Initialized Successfully!");
  Serial.print("Frequency: ");
  Serial.print(LORA_FREQUENCY / 1E6);
  Serial.println(" MHz");
  
  // Set LoRa parameters to match receiver
  LoRa.setSpreadingFactor(12);
  LoRa.setSignalBandwidth(125E3);
  LoRa.setCodingRate4(5);
  LoRa.setPreambleLength(8);
  LoRa.setSyncWord(0x12);
  
  // Initialize sensors here
  // Example: bmp.begin(0x76);
  
  Serial.println("Cansat ready to send telemetry and receive commands");
}

void loop() {
  // Check for incoming LoRa packets (commands)
  checkIncomingCommands();
  
  // Send telemetry data periodically
  sendTelemetryData();
  
  delay(10);
}

// Check for incoming commands from ground station
void checkIncomingCommands() {
  int packetSize = LoRa.parsePacket();
  
  if (packetSize) {
    // Read packet type
    byte packetType = LoRa.read();
    
    // Read the rest of the packet
    String packetData = "";
    while (LoRa.available()) {
      packetData += (char)LoRa.read();
    }
    
    if (packetType == COMMAND_PACKET) {
      // Process command
      processCommand(packetData);
    }
  }
}

// Process received command
void processCommand(String command) {
  Serial.print("Received command: ");
  Serial.println(command);
  
  // Handle different commands
  if (command == "set_time_0") {
    // Reset packet counter and other variables
    packetCounter = 0;
    Serial.println("Time reset to 0");
    
    // Send acknowledgment back to ground station
    sendCommandResponse("ACK: Time reset");
  } else if (command == "stop_telemetry") {
    // Implement telemetry stop logic
    Serial.println("Telemetry stopped");
    sendCommandResponse("ACK: Telemetry stopped");
  } else if (command == "resume_telemetry") {
    // Implement telemetry resume logic
    Serial.println("Telemetry resumed");
    sendCommandResponse("ACK: Telemetry resumed");
  } else {
    // Unknown command
    Serial.print("Unknown command: ");
    Serial.println(command);
    sendCommandResponse("NACK: Unknown command");
  }
}

// Send command response back to ground station
void sendCommandResponse(String response) {
  Serial.print("Sending response: ");
  Serial.println(response);
  
  LoRa.beginPacket();
  LoRa.write(COMMAND_PACKET);  // Same packet type for responses
  LoRa.print(response);
  LoRa.endPacket();
}

// Send telemetry data to ground station
void sendTelemetryData() {
  unsigned long currentTime = millis();
  
  if (currentTime - lastTelemetrySend >= telemetryInterval) {
    // Update sensor readings (replace with actual sensor readings)
    updateSensorData();
    
    // Create CSV formatted telemetry data
    String telemetryData = createTelemetryCSV();
    
    // Send via LoRa
    LoRa.beginPacket();
    LoRa.write(TELEMETRY_PACKET);
    LoRa.print(telemetryData);
    LoRa.endPacket();
    
    Serial.print("Telemetry sent: ");
    Serial.println(telemetryData);
    
    lastTelemetrySend = currentTime;
  }
}

// Update simulated sensor data (replace with actual sensor readings)
void updateSensorData() {
  // Simulate flight profile
  static unsigned long startTime = millis();
  unsigned long elapsedTime = millis() - startTime;
  float flightTime = elapsedTime / 1000.0; // Convert to seconds
  
  // Simple flight simulation
  if (flightTime < 10) {
    // Launch pad
    altitude = 0;
  } else if (flightTime < 30) {
    // Ascent phase
    altitude = (flightTime - 10) * 50; // Climb at 50m/s
  } else if (flightTime < 60) {
    // Descent phase
    altitude = 1000 - (flightTime - 30) * 33.33; // Descend from 1000m
  } else {
    // Landed
    altitude = 0;
  }
  
  // Update other parameters based on altitude
  temperature = 25.0 - (altitude / 100); // Temperature decreases with altitude
  pressure = 1013.25 * exp(-0.00012 * altitude); // Pressure decreases with altitude
  voltage = 12.0 - (flightTime / 100); // Voltage slowly decreases
  packetCounter++;
}

// Create CSV formatted telemetry data
String createTelemetryCSV() {
  String csvData = "";
  
  // Format: timestamp,lat,long,avgVel,gyroSpinRate,gyroDirection,gyroWheelDirection,
  //         gyroX,gyroY,gyroZ,accelerometerX,accelerometerY,accelerometerZ,
  //         altitude,temperature,pressure,voltage,sent,received,state
  
  csvData += String(millis()); // timestamp
  csvData += "," + String(26.720333, 6); // lat
  csvData += "," + String(84.303806, 6); // long
  csvData += "," + String(0.0); // avgVel
  csvData += "," + String(0.0); // gyroSpinRate
  csvData += "," + String(0); // gyroDirection
  csvData += "," + String("00"); // gyroWheelDirection
  csvData += "," + String(0.0); // gyroX
  csvData += "," + String(0.0); // gyroY
  csvData += "," + String(0.0); // gyroZ
  csvData += "," + String(0.0); // accelerometerX
  csvData += "," + String(0.0); // accelerometerY
  csvData += "," + String(0.0); // accelerometerZ
  csvData += "," + String(altitude, 2); // altitude
  csvData += "," + String(temperature, 2); // temperature
  csvData += "," + String(pressure, 2); // pressure
  csvData += "," + String(voltage, 2); // voltage
  csvData += "," + String(packetCounter); // sent
  csvData += "," + String(packetCounter); // received
  csvData += "," + String(getFlightState()); // state
  
  return csvData;
}

// Determine flight state based on altitude
int getFlightState() {
  if (altitude <= 0) {
    return 1; // LAUNCH_PAD or LANDED
  } else if (altitude < 500) {
    return 2; // ASCENT
  } else if (altitude < 1000) {
    return 3; // CANSAT_DEPLOY
  } else if (altitude > 500) {
    return 4; // DESCENT
  } else {
    return 6; // LANDED
  }
}