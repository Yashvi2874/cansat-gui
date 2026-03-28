@echo off

echo Checking if MongoDB is already running...
tasklist | findstr mongod >nul
if %errorlevel% == 0 (
    echo MongoDB is already running.
) else (
    echo Starting MongoDB...
    start "MongoDB" /min "C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe" --dbpath "C:\data\db"
    timeout /t 10 /nobreak >nul
)

echo Starting Backend Server...
start "Backend" cmd /k "cd backend && node server.js"
timeout /t 5 /nobreak >nul

echo Starting Map Tile Server...
start "MapServer" cmd /k "cd backend && node mapServer.js"
timeout /t 5 /nobreak >nul

echo Starting Frontend (Vite)...
start "Frontend" cmd /k "cd frontend && npm run start"

echo All services started!
echo Open your browser and go to http://localhost:5173
echo Backend API available at http://localhost:3000
echo Main map tiles available at http://localhost:3000/tiles/{z}/{x}/{y}.png
echo Alternate map server available at http://localhost:8080
echo To stop all services, run stop.bat
pause