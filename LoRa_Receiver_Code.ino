// LoRa Receiver Code for Cansat Ground Station
// This code runs on the LoRa receiver module connected to the ground station
// It receives commands from the GUI via serial and forwards them to the Cansat
// It also receives telemetry data from the Cansat and forwards it to the GUI

#include <SPI.h>
#include <LoRa.h>

// LoRa pin definitions
#define LORA_SS   10   // D10
#define LORA_RST  9    // D9
#define LORA_DIO0 2    // D2

// LoRa frequency (adjust according to your region)
#define LORA_FREQUENCY 433E6  // 433 MHz (Europe/Asia) or 915E6 (North America)

// Packet type identifiers
#define COMMAND_PACKET 0x01
#define TELEMETRY_PACKET 0x02

// Serial communication with PC
#define SERIAL_BAUD 115200

// Buffer for incoming serial data from GUI
String serialCommand = "";
bool commandAvailable = false;

// Dummy data generation variables
unsigned long lastTelemetrySend = 0;
unsigned long telemetryInterval = 2000; // Send telemetry every 2 seconds
float altitude = 0;
float temperature = 25.0;
float pressure = 1013.25;
float voltage = 12.0;
int packetCounter = 0;
int sentCount = 0;
int receivedCount = 0;
unsigned long startTime = 0;

void setup() {
  // Initialize serial communication
  Serial.begin(SERIAL_BAUD);
  while (!Serial); // Wait for Serial Monitor to be opened
  
  Serial.println("LoRa Receiver Initializing...");

  // Setup LoRa module
  LoRa.setPins(LORA_SS, LORA_RST, LORA_DIO0);
  
  if (!LoRa.begin(LORA_FREQUENCY)) {
    Serial.println("LoRa initialization failed!");
    while (1);
  }
  
  Serial.println("LoRa Receiver Initialized Successfully!");
  Serial.print("Frequency: ");
  Serial.print(LORA_FREQUENCY / 1E6);
  Serial.println(" MHz");
  
  // Set LoRa parameters for better reliability
  LoRa.setSpreadingFactor(12);     // SF7-SF12, higher = longer range, slower
  LoRa.setSignalBandwidth(125E3);  // Bandwidth in Hz
  LoRa.setCodingRate4(5);          // Error correction coding rate
  LoRa.setPreambleLength(8);       // Preamble length
  LoRa.setSyncWord(0x12);          // Sync word for network filtering
  
  startTime = millis();
  Serial.println("Ready to receive commands and telemetry data");
}

void loop() {
  // Check for incoming serial data from GUI (commands)
  checkSerialCommands();
  
  // Check for incoming LoRa packets (telemetry)
  checkLoRaPackets();
  
  // Send any pending commands via LoRa
  if (commandAvailable) {
    sendCommandViaLoRa(serialCommand);
    commandAvailable = false;
    serialCommand = "";
  }
  
  // Generate and send dummy telemetry data if no real data received
  generateDummyTelemetry();
  
  delay(10); // Small delay to prevent overwhelming the system
}

// Check for incoming serial data from the GUI
void checkSerialCommands() {
  while (Serial.available()) {
    char c = Serial.read();
    
    // Collect characters until we get a newline
    if (c == '\n') {
      commandAvailable = true;
      break;
    } else if (c != '\r') { // Ignore carriage returns
      serialCommand += c;
    }
  }
}

// Send command to Cansat via LoRa
void sendCommandViaLoRa(String command) {
  Serial.print("Sending command via LoRa: ");
  Serial.println(command);
  
  LoRa.beginPacket();
  LoRa.write(COMMAND_PACKET);  // Packet type identifier
  LoRa.print(command);
  LoRa.endPacket();
  
  Serial.println("Command sent successfully");
  
  // Increment sent count when sending commands
  if (command == "set_time_0") {
    sentCount++;
    Serial.print("Sent count incremented to: ");
    Serial.println(sentCount);
  }
}

// Check for incoming LoRa packets (telemetry data)
void checkLoRaPackets() {
  int packetSize = LoRa.parsePacket();
  
  if (packetSize) {
    // Read packet type
    byte packetType = LoRa.read();
    
    // Read the rest of the packet
    String packetData = "";
    while (LoRa.available()) {
      packetData += (char)LoRa.read();
    }
    
    // Get RSSI of the received packet
    int rssi = LoRa.packetRssi();
    
    if (packetType == TELEMETRY_PACKET) {
      // This is telemetry data from Cansat
      Serial.print(packetData);  // Forward telemetry to GUI
      Serial.print(",RSSI:");
      Serial.println(rssi);
      receivedCount++; // Increment received count
    } else if (packetType == COMMAND_PACKET) {
      // This would be a command response from Cansat (if implemented)
      Serial.print("Command response: ");
      Serial.print(packetData);
      Serial.print(",RSSI:");
      Serial.println(rssi);
    } else {
      // Unknown packet type
      Serial.print("Unknown packet type: ");
      Serial.print(packetType);
      Serial.print(", Data: ");
      Serial.print(packetData);
      Serial.print(",RSSI:");
      Serial.println(rssi);
    }
  }
}

// Generate dummy telemetry data similar to server
void generateDummyTelemetry() {
  unsigned long currentTime = millis();
  
  if (currentTime - lastTelemetrySend >= telemetryInterval) {
    // Update dummy data to simulate flight
    updateDummyData();
    
    // Create CSV formatted telemetry data
    String telemetryData = createDummyTelemetryCSV();
    
    // Send via serial to GUI (simulating what would come from LoRa)
    Serial.println(telemetryData);
    
    lastTelemetrySend = currentTime;
    receivedCount++; // Increment received count for dummy data too
  }
}

// Update dummy sensor data to simulate flight profile
void updateDummyData() {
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

// Create CSV formatted telemetry data (matching server format)
String createDummyTelemetryCSV() {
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
  csvData += "," + String(sentCount); // sent (from command counter)
  csvData += "," + String(receivedCount); // received
  csvData += "," + String(getFlightState()); // state
  
  return csvData;
}

// Determine flight state based on altitude
int getFlightState() {
  if (altitude <= 0 && millis() - startTime < 10000) {
    return 1; // LAUNCH_PAD
  } else if (altitude < 500) {
    return 2; // ASCENT
  } else if (altitude < 1000) {
    return 3; // CANSAT_DEPLOY
  } else if (altitude > 500) {
    return 4; // DESCENT
  } else if (altitude <= 0) {
    return 6; // LANDED
  } else {
    return 1; // Default to LAUNCH_PAD
  }
}
