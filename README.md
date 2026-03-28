# Cansat Ground Station GUI

Ground station dashboard built for the **IN-SPACe CanSat Competition 2024-25** by **Somaiya Space Research Project (SSRP)** — Team ID: **2024-ASI-CANSAT-071**.

The system receives live telemetry from the CanSat payload over LoRa, visualizes it in real-time, and persists all data to MongoDB and Excel.

---

| CanSat Telemetry Dashboard | Homepage |
|-----------|-------------|
| ![CanSat Model](readme_imgs/Cansat.png) | ![Dashboard](readme_imgs/1st-display.png) |

---

## What It Does

- Receives telemetry from the CanSat via LoRa → Arduino (serial) → backend server
- Streams data to the frontend in real-time using Server-Sent Events (SSE)
- Displays live charts: altitude, velocity, accelerometer (X/Y/Z), gyro spin rate, temperature vs altitude, pressure vs altitude
- Shows a 3D Cesium simulation of the CanSat model with real orientation (Madgwick AHRS filter)
- Tracks GPS position on an interactive Leaflet map (offline tiles via local TileServer-GL on port 8080)
- Supports dual GPS: standard GNSS + NAVIC (NAVIC activates after 40 seconds)
- Displays flight software state machine: Launch Pad → Ascent → CanSat Deploy → Descent → Parachute Release → Landed
- Persists all telemetry to MongoDB and to an Excel file (`backend/cansat_telemetry.xlsx`)
- Allows CSV export of all stored telemetry from the dashboard
- Supports sending commands to the CanSat: `set_time_0`, `stop_telemetry`, `resume_telemetry`
- Mission timer with persistence across page reloads (localStorage)
- Expandable chart modals with download-as-PNG support

---

## Tech Stack

| Layer | Stack |
|---|---|
| Frontend | React 18, Vite, Chart.js, ECharts GL (3D trajectory), Cesium (3D globe), React-Leaflet |
| Backend | Node.js, Express, SerialPort, Mongoose, XLSX |
| Database | MongoDB |
| Map Tiles | TileServer-GL (offline `.mbtiles`) |
| Hardware | Arduino + LoRa (433 MHz) |

---

## Project Structure

```
Cansat_Gui/
├── backend/
│   ├── server.js              # Express server: serial, SSE, REST API, MongoDB
│   ├── mapServer.js           # TileServer-GL for offline map tiles (port 8080)
│   ├── config.json            # Map tile server config
│   ├── basic-style.json       # Map style definition
│   └── cansat_telemetry.xlsx  # Auto-generated Excel backup of all telemetry
├── frontend/
│   ├── src/
│   │   ├── App.jsx            # Router: /, /cansatpage, /sim
│   │   ├── home/              # Landing page with Start Telemetry button
│   │   ├── cansat/            # Main telemetry dashboard (CansatTelemetry.jsx)
│   │   ├── flightsoftware/    # Flight state indicator component
│   │   ├── Map/               # Leaflet GNSS map component
│   │   ├── Navball/           # 3D navball with complementary filter
│   │   ├── Simulation/        # Cesium 3D CanSat simulation (offline)
│   │   └── navbar/            # Navigation bar
│   └── public/assets/
│       ├── cansat.glb         # 3D CanSat model
│       └── map.mbtiles        # Offline map tiles
├── LoRa_Receiver_Code.ino     # Arduino code for ground station LoRa receiver
├── LoRa_Transmitter_Code.ino  # Arduino code for CanSat LoRa transmitter
├── start.bat                  # One-click startup script (Windows)
└── stop.bat                   # One-click shutdown script (Windows)
```

---

## Prerequisites

- Node.js v14+
- MongoDB (installed and accessible at `localhost:27017`)
- Arduino IDE (for uploading LoRa firmware)

---

## Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd Cansat_Gui
   ```

2. Install backend dependencies:
   ```bash
   cd backend
   npm install
   ```

3. Install frontend dependencies:
   ```bash
   cd ../frontend
   npm install
   ```

---

## Running the Project

### Option 1 — One-click (Windows)

Double-click `start.bat`. It will:
1. Check if MongoDB is running, and start it if not (expects `C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe` and `C:\data\db`)
2. Start the backend server (`node server.js`) on port 3000
3. Start the map tile server (`node mapServer.js`) on port 8080
4. Start the frontend Vite dev server on port 5173

To stop everything, double-click `stop.bat` — it kills all `node.exe` and `mongod.exe` processes.

### Option 2 — Manual

Start MongoDB:
```bash
mongod --dbpath C:\data\db
```

Start the backend:
```bash
cd backend
npm start
```

Start the map tile server (separate terminal):
```bash
cd backend
node mapServer.js
```

Start the frontend:
```bash
cd frontend
npm start
```

Open `http://localhost:5173` in your browser.

---

## Usage

1. Open `http://localhost:5173` — you'll see the SSRP landing page with the mission timer and a "Start Telemetry" button.
2. Connect the LoRa receiver Arduino to your PC via USB.
3. Click "Start Telemetry". The backend auto-detects the COM port (priority: COM11 → COM5 → any Arduino/WCH device) and begins reading serial data.
4. The dashboard at `/cansatpage` shows all live charts, the GNSS map, the 3D Cesium simulation, and the flight state indicator.
5. Use the command buttons on the dashboard to send `set_time_0`, stop, or resume telemetry.
6. Click any chart to expand it in a modal. Use the download button to save it as PNG.
7. Open the telemetry table to browse all received packets. Export as CSV from the dashboard.

---

## COM Port Configuration

The backend auto-scans available ports in this order:
1. COM11
2. COM5
3. Any port with an Arduino or WCH USB-serial manufacturer string

If no port is found, the server stays idle (no dummy data by default — dummy data generation is present in the code but commented out for competition use).

You can also manually select a COM port from the dashboard UI via the `/api/com-ports` and `/api/connect-port` endpoints.

---

## Telemetry Data Fields

Each packet contains:

| Field | Description |
|---|---|
| `timestamp` | ISO timestamp |
| `lat` / `long` | GNSS coordinates |
| `navicLat` / `navicLong` | NAVIC coordinates (active after 40s) |
| `avgVel` | Average velocity (m/s) |
| `gyroSpinRate` | Spin rate (°/s) |
| `gyroDirection` | 0 = CW, 1 = CCW |
| `gyroWheelDirection` | Reaction wheel direction code (00/01/10/11) |
| `gyroX/Y/Z` | Angular velocity (°/s) |
| `accelerometerX/Y/Z` | Body-frame acceleration (m/s²) |
| `altitude` | Altitude (m) |
| `temperature` | Temperature (°C) |
| `pressure` | Pressure (hPa) |
| `voltage` | Battery voltage (V) |
| `sent` / `received` | Ground station packet counters |
| `state` | Flight software state (1–6) |

---

## Flight Software States

| # | State |
|---|---|
| 1 | LAUNCH PAD |
| 2 | ASCENT |
| 3 | CANSAT DEPLOY |
| 4 | DESCENT |
| 5 | PARACHUTE RELEASE |
| 6 | LANDED |

---

## LoRa Hardware Setup

- Frequency: 433 MHz
- Spreading Factor: SF12
- Bandwidth: 125 kHz
- Coding Rate: 4/5
- Sync Word: 0x12
- Baud rate (serial to PC): 57600

Upload `LoRa_Receiver_Code.ino` to the ground station Arduino and `LoRa_Transmitter_Code.ino` to the CanSat microcontroller. The receiver forwards incoming LoRa packets as CSV over serial to the backend, and relays commands from the backend back to the CanSat.

---

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/start-telemetry` | Start telemetry and auto-connect serial |
| GET | `/telemetry-stream/cansat` | SSE stream of live telemetry |
| GET | `/api/telemetry` | Last 100 records from MongoDB |
| DELETE | `/api/telemetry` | Clear all telemetry from DB |
| GET | `/api/telemetry/export` | Download all telemetry as CSV |
| GET | `/api/com-ports` | List available COM ports |
| POST | `/api/connect-port` | Connect to a specific COM port |
| POST | `/command` | Send a command to the CanSat |

---

## Competition

This project was developed for the **IN-SPACe CanSat Competition 2024-25**, organized by the Indian National Space Promotion and Authorisation Centre (IN-SPACe) and the Aeronautical Society of India (AeSI).

Team: **Somaiya Space Research Project (SSRP)**
Institution: K.J. Somaiya Institute of Technology
Team ID: **2024-ASI-CANSAT-071**

---

## License

Proprietary — for educational use by the Somaiya Space Research Project team.
