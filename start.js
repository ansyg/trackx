// The stable entry for Passenger. The engine installs this file as the app root's start file and runs the active
// release through the `current` link, so switching or rolling back a release never changes this file.
//
// Secrets stay on the server: the env file is read here, never packaged into an artifact.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const envFile = process.env.DEPLOYX_ENV_FILE || path.join(os.homedir(), "trackx.env");
try {
  for (const raw of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
} catch {
  console.error(`env file not found at ${envFile}; the app starts without it`);
}
process.env.NODE_ENV = "production";

require(path.join(__dirname, "current", "server.js"));
