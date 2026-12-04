/**
 * Telegram bot process (long polling). Run from the project root:
 *   npm run bot:dev     (restarts when files change)
 *   npm run bot:start   (production, under PM2 in milestone 7)
 *
 * Only one process may poll with a given token. Use a separate dev bot locally.
 * The same process sends the reminders (bot/scheduler.ts).
 */

import "./env";

import { GrammyError } from "grammy";
import { getPrisma } from "../src/lib/db";
import { configureApi } from "./api";
import { ConfigError, readConfig, type BotConfig } from "./config";
import { createBot } from "./handlers";
import { log } from "./log";
import { BUTTONS, COMMANDS } from "./messages";
import { startReminderScheduler } from "./scheduler";

function loadConfig(): BotConfig {
  try {
    return readConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) {
      log.error(err.message);
      process.exit(1);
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
  if (config.expectedUsername && config.expectedUsername.toLowerCase() !== username.toLowerCase()) {
    log.warn(
      `NEXT_PUBLIC_BOT_USERNAME is "${config.expectedUsername}" but this token belongs to @${username}: the web app's reminder links open a different bot.`,
    );
  }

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
  if (config.adminChatIds.length === 0) log.warn("ADMIN_CHAT_IDS is empty: no run summaries or error alerts will be sent.");

  const scheduler = startReminderScheduler({
    db,
    api: bot.api,
    webAppUrl: config.webAppUrl,
    adminChatIds: config.adminChatIds,
  });
  // Catch up at startup (e.g. after a restart at 10:00), without delaying polling.
  void scheduler.runNow("startup");

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info(`${signal} received, stopping.`);
    await scheduler.stop();
    await bot.stop();
    await db.$disconnect();
    process.exit(0);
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
  } else {
    log.error("Bot stopped:", err);
  }
  process.exit(1);
});
