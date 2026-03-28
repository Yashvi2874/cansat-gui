const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const PORT = 8080;
const MBTILES_FILENAME = "map.mbtiles";
const CONFIG_FILENAME = "config.json";
const mbtilesFile = path.join(
  __dirname,
  "..",
  "frontend",
  "public",
  "assets",
  MBTILES_FILENAME
);
const configFile = path.join(__dirname, CONFIG_FILENAME);

if (!fs.existsSync(mbtilesFile)) {
  console.error(
    `ERROR: MBTiles file not found at "${mbtilesFile}". Place it in the correct directory or update the path.`
  );
  process.exit(1);
}
if (!fs.existsSync(configFile)) {
  console.error(
    `ERROR: Config file not found at "${configFile}". Make sure the config file exists.`
  );
  process.exit(1);
}

const tileServerProcess = spawn(
  "npx",
  [
    "tileserver-gl",
    "--file",
    mbtilesFile,
    "--config",
    configFile,
    "--port",
    PORT.toString(),
    "--verbose",
  ],
  {
    stdio: "inherit",
    shell: true,
    windowsHide: true,
  }
);

tileServerProcess.on("close", (code) => {
  console.log(`Tile server exited with code ${code}.`);
});

console.log(`Tile server starting on http://localhost:${PORT}`);