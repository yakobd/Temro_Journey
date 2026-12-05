/**
 * PM2 processes for the server (see DEPLOY.md). From the project root:
 *
 *   bash deploy/update.sh     builds a release, then runs pm2 start (first time) or pm2 reload
 *
 * Both apps run in ~/temro80-releases/current, the symlink deploy/update.sh
 * switches to each new release (DEPLOY.md, "Updating"). A reload or restart
 * therefore always starts the live release. TEMRO80_APP_DIR overrides the folder.
 *
 * Both read the release's .env, a link to ~/temro80/.env (Next.js and bot/env.ts load it themselves).
 * Logs go to ~/logs/temro80 (create it once: mkdir -p ~/logs/temro80);
 * pm2-logrotate rotates them.
 */

/* eslint-disable @typescript-eslint/no-require-imports -- PM2 loads this file as CommonJS. */
const os = require("node:os");
const path = require("node:path");

// The symlink itself, not the folder it points to now: resolved anew at every (re)start.
const ROOT = process.env.TEMRO80_APP_DIR || path.join(os.homedir(), "temro80-releases", "current");
const LOGS = path.join(os.homedir(), "logs", "temro80");

module.exports = {
  apps: [
    {
      name: "temro80-web",
      cwd: ROOT,
      // `next start`, run directly (not through npm) so PM2's signals reach Next.js.
      script: "node_modules/next/dist/bin/next",
      args: "start --hostname 127.0.0.1 --port 3080",
      interpreter: "node",
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production" },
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
      interpreter: "node",
      node_args: "--import tsx",
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production" },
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
