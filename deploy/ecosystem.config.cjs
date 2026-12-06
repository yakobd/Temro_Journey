/**
 * PM2 processes for the server (see DEPLOY.md). From the project root:
 *
 *   bash deploy/update.sh     builds a release, then runs pm2 start (first time) or pm2 reload
 *
 * Both apps run in ~/temro80-releases/current, the symlink deploy/update.sh
 * switches to each new release (DEPLOY.md, "Updating"). A reload or restart
 * therefore always starts the live release. TEMRO80_APP_DIR overrides the folder.
 *
 * Node 24, explicitly. The server's PM2 daemon and six other apps run on the system
 * Node 20 (/usr/bin/node), and the nvm default stays "system", so a plain "node" here
 * would mean Node 20. Both apps get the Node 24 binary as their interpreter instead:
 * TEMRO_NODE (environment, or the release's .env) if set, otherwise the newest
 * ~/.nvm/versions/node/v24.*. If neither gives a Node 24, loading this file throws,
 * and PM2 starts or reloads nothing. Nothing here touches the other apps.
 *
 * Both read the release's .env, a link to ~/temro80/.env (Next.js and bot/env.ts load it themselves).
 * Logs go to ~/logs/temro80 (create it once: mkdir -p ~/logs/temro80).
 */

/* eslint-disable @typescript-eslint/no-require-imports -- PM2 loads this file as CommonJS. */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// The symlink itself, not the folder it points to now: resolved anew at every (re)start.
const ROOT = process.env.TEMRO80_APP_DIR || path.join(os.homedir(), "temro80-releases", "current");
const LOGS = path.join(os.homedir(), "logs", "temro80");
const NVM_DIR = process.env.NVM_DIR || path.join(os.homedir(), ".nvm");

function fail(message) {
  throw new Error(
    `[temro80] ${message}\n` +
      "Both temro80 apps must run on Node 24. Set TEMRO_NODE in .env to the Node 24 binary " +
      "(e.g. /root/.nvm/versions/node/v24.23.0/bin/node). Never change the nvm default or /usr/bin/node.",
  );
}

/** TEMRO_NODE from the environment, else from the .env of this checkout (deploy/../.env). */
function temroNodeSetting() {
  if (process.env.TEMRO_NODE) return process.env.TEMRO_NODE.trim();
  const envFile = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envFile)) return "";
  let value = "";
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^\s*TEMRO_NODE\s*=\s*(.*?)\s*$/.exec(line);
    if (m) value = m[1].replace(/^["']|["']$/g, "");
  }
  return value;
}

/** The newest Node 24 installed with nvm, or "". */
function newestNvmNode24() {
  const dir = path.join(NVM_DIR, "versions", "node");
  if (!fs.existsSync(dir)) return "";
  const versions = fs
    .readdirSync(dir)
    .filter((v) => /^v24\.\d+\.\d+$/.test(v))
    .sort((a, b) => {
      const [, a1, a2] = a.slice(1).split(".").map(Number);
      const [, b1, b2] = b.slice(1).split(".").map(Number);
      return b1 - a1 || b2 - a2;
    });
  return versions.length ? path.join(dir, versions[0], "bin", "node") : "";
}

/** The absolute path of the Node 24 binary for both apps, checked by running it. */
function node24() {
  const setting = temroNodeSetting();
  const bin = setting || newestNvmNode24();
  if (!bin) fail(`TEMRO_NODE is not set and no Node 24 was found in ${path.join(NVM_DIR, "versions", "node")}.`);
  if (!path.isAbsolute(bin)) fail(`TEMRO_NODE must be an absolute path, not "${bin}".`);
  if (!fs.existsSync(bin)) fail(`${setting ? "TEMRO_NODE" : "nvm's Node 24"} points to ${bin}, which does not exist.`);
  let version;
  try {
    version = execFileSync(bin, ["-v"], { encoding: "utf8" }).trim();
  } catch (err) {
    fail(`${bin} -v failed: ${err.message}`);
  }
  if (!/^v24\./.test(version)) fail(`${bin} is Node ${version}, not Node 24.`);
  return bin;
}

const NODE = node24();
// Node 24's folder first, so anything the apps start with `node` or `npx` is Node 24 too.
const PATH = [path.dirname(NODE), process.env.PATH || "/usr/local/bin:/usr/bin:/bin"].join(path.delimiter);

module.exports = {
  apps: [
    {
      name: "temro80-web",
      cwd: ROOT,
      // `next start`, run directly (not through npm) so PM2's signals reach Next.js.
      script: "node_modules/next/dist/bin/next",
      args: "start --hostname 127.0.0.1 --port 3080",
      interpreter: NODE,
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production", PATH },
      // Exactly these file names: without merge_logs PM2 appends the process id (web.out-7.log).
      merge_logs: true,
      out_file: path.join(LOGS, "web.out.log"),
      error_file: path.join(LOGS, "web.error.log"),
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      // Restart on crash, but give up after 10 crashes in a row that each lived < 30 s.
      autorestart: true,
      min_uptime: "30s",
      max_restarts: 10,
      restart_delay: 3000,
      max_memory_restart: "600M",
      kill_timeout: 10000,
    },
    {
      name: "temro80-bot",
      cwd: ROOT,
      // Exactly one process: Telegram allows one poller per token, and the reminder
      // scheduler must not run twice. Never use cluster mode or more instances.
      script: "bot/main.ts",
      interpreter: NODE,
      node_args: "--import tsx",
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production", PATH },
      merge_logs: true,
      out_file: path.join(LOGS, "bot.out.log"),
      error_file: path.join(LOGS, "bot.error.log"),
      // bot/log.ts already timestamps every line.
      autorestart: true,
      min_uptime: "30s",
      max_restarts: 10,
      restart_delay: 5000,
      // 78 = bad settings (missing or rejected token, dev bot in production): restarting cannot help.
      stop_exit_codes: [78],
      // The bot waits up to 30 s for a reminder run in progress (SHUTDOWN_GRACE_MS) and exits
      // by itself within 33 s. PM2 must not kill it before that.
      kill_timeout: 40000,
    },
  ],
};
