/**
 * Telegram bot process (long polling). Run from the project root:
 *   npm run bot:dev     (restarts when files change)
 *   npm run bot:start   (production: PM2 runs it from deploy/ecosystem.config.cjs)
 *
 * Only one process may poll with a given token. Use a separate dev bot locally.
 * The same process sends the reminders (bot/scheduler.ts) and the committee's
 * messages (bot/broadcast-sender.ts), and writes a heartbeat every minute for
 * /api/health (bot/heartbeat.ts).
 *
 * On SIGINT/SIGTERM (Ctrl+C, pm2 restart/reload/stop) it stops polling and
 * waits up to 30 seconds for a reminder or message run in progress, so a
 * restart never loses a claimed send (see SHUTDOWN_GRACE_MS and runReminders).
 */

import "./env";

import { GrammyError } from "grammy";
import { summaryRecipients } from "../src/lib/admin/roles-db";
import { getPrisma } from "../src/lib/db";
import { configureApi } from "./api";
import { startBroadcastSender } from "./broadcast-sender";
import { ConfigError, isDevBotInProduction, readConfig, type BotConfig } from "./config";
import { createBot } from "./handlers";
import { startHeartbeat } from "./heartbeat";
import { log } from "./log";
import { BUTTONS, COMMANDS } from "./messages";
import { SHUTDOWN_GRACE_MS, startReminderScheduler } from "./scheduler";

/** Exit even if something in the shutdown hangs (PM2's kill_timeout is longer still). */
const SHUTDOWN_HARD_LIMIT_MS = SHUTDOWN_GRACE_MS + 3_000;

/**
 * Exit code for settings that a restart cannot fix (missing or rejected token,
 * dev bot in production). PM2 does not restart on it (stop_exit_codes in
 * deploy/ecosystem.config.cjs), so the error stays at the end of the log.
 */
const EXIT_CONFIG = 78;

function loadConfig(): BotConfig {
  try {
    return readConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      log.error(err.message);
      process.exit(EXIT_CONFIG);
    }
    throw err;
  }
}

async function main() {
  const config = loadConfig();
  const db = getPrisma();

  try {
    const count = await db.event.count({ where: { published: true } });
    log.info(`Database OK: ${count} published programs.`);
    if (count === 0) log.warn("No published programs in the database. Run npm run db:seed.");
  } catch (err) {
    log.error("Cannot reach the database (DATABASE_URL). Is it running? Try npm run db:up.", err);
    process.exit(1);
  }

  const bot = createBot(config, db);
  configureApi(bot.api);
  await bot.init();
  const username = bot.botInfo.username ?? String(bot.botInfo.id);
  log.info(`Signed in as @${username}.`);
  if (isDevBotInProduction(process.env.NODE_ENV, username)) {
    log.error(
      `Refusing to start: NODE_ENV is "production" but this token belongs to the dev bot @${username}. ` +
        "Put the real bot's token in TELEGRAM_BOT_TOKEN (and its username in NEXT_PUBLIC_BOT_USERNAME).",
    );
    await db.$disconnect();
    process.exit(EXIT_CONFIG);
  }
  if (config.expectedUsername && config.expectedUsername.toLowerCase() !== username.toLowerCase()) {
    log.warn(
      `NEXT_PUBLIC_BOT_USERNAME is "${config.expectedUsername}" but this token belongs to @${username}: the web app's reminder links open a different bot.`,
    );
  }

  // Signed in: written now and every minute. /api/health reports the bot down without it.
  const heartbeat = startHeartbeat(db);

  await bot.api.setMyCommands(COMMANDS);
  if (config.webAppUrl) {
    await bot.api.setChatMenuButton({
      menu_button: { type: "web_app", text: BUTTONS.menu, web_app: { url: config.webAppUrl } },
    });
    log.info(`Menu button and "${BUTTONS.map}" open ${config.webAppUrl}`);
  } else {
    await bot.api.setChatMenuButton({ menu_button: { type: "default" } });
    log.warn(`Web App buttons are off: ${config.webAppSkipReason}.`);
  }

  if (config.invalidAdminChatIds.length > 0) {
    log.warn(`Ignoring ADMIN_CHAT_IDS entries that are not chat ids: ${config.invalidAdminChatIds.join(", ")}`);
  }
  if (config.adminChatIds.length === 0) log.warn("ADMIN_CHAT_IDS is empty: there is no owner, and only admins who asked for them get summaries.");

  // Owners (ADMIN_CHAT_IDS) and the dashboard admins who asked for summaries, read at each
  // summary; the owners alone if the database cannot answer.
  const summaryChatIds = () => summaryRecipients(db, config.adminChatIds).catch(() => config.adminChatIds);

  const scheduler = startReminderScheduler({
    db,
    api: bot.api,
    webAppUrl: config.webAppUrl,
    summaryChatIds,
  });
  const broadcasts = startBroadcastSender({ db, api: bot.api, webAppUrl: config.webAppUrl, summaryChatIds });
  // Catch up at startup (e.g. after a restart at 10:00), without delaying polling.
  void scheduler.runNow("startup");
  void broadcasts.runNow("startup");

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info(`${signal} received, shutting down.`);
    setTimeout(() => {
      log.error(`Shutdown took longer than ${SHUTDOWN_HARD_LIMIT_MS / 1000} s; exiting anyway.`);
      process.exit(1);
    }, SHUTDOWN_HARD_LIMIT_MS).unref();

    // Stop polling and let the reminder and message runs finish, side by side. Both stop
    // claiming new sends at once, before anything else is awaited.
    heartbeat.stop();
    const [, reminders, messages] = await Promise.all([
      bot.stop().catch((err: unknown) => log.warn("Stopping polling failed:", String(err))),
      scheduler.stop(),
      broadcasts.stop(),
    ]);
    if (reminders !== "idle") log.info(`Reminder run at shutdown: ${reminders}.`);
    if (messages !== "idle") log.info(`Message run at shutdown: ${messages}.`);
    await db.$disconnect();
    log.info("Stopped.");
    process.exit(reminders === "timed out" || messages === "timed out" ? 1 : 0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => log.error("Unhandled rejection:", reason));

  await bot.start({
    allowed_updates: ["message", "callback_query"],
    onStart: () => log.info("Polling for updates. Press Ctrl+C to stop."),
  });
}

main().catch((err: unknown) => {
  if (err instanceof GrammyError && err.error_code === 409) {
    log.error(
      "Telegram stopped this bot (409 Conflict): another process is polling with the same token, and Telegram allows only one. " +
        "Stop the other one. Never run the local dev bot and the server bot with the same token.",
    );
  } else if (err instanceof GrammyError && err.error_code === 401) {
    log.error("Telegram rejected TELEGRAM_BOT_TOKEN (401 Unauthorized). Check the token from @BotFather.");
    process.exit(EXIT_CONFIG);
  } else {
    log.error("Bot stopped:", err);
  }
  process.exit(1);
});
