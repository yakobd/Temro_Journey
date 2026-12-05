/**
 * Send one reminder, exactly as subscribers would get it, to the
 * ADMIN_CHAT_IDS only. Writes no ReminderLog row.
 *
 *   npm run reminders:test -- --event yaredawi-zema --offset 7
 *   npm run reminders:test yaredawi-zema 7          (same, works in PowerShell too)
 */

import "../env";

import { Api } from "grammy";
import { parseArgs } from "node:util";
import { getPrisma } from "../../src/lib/db";
import { toJubileeEvent } from "../../src/lib/events";
import { REMINDER_OFFSETS_DAYS, type ReminderOffsetDays } from "../../src/lib/reminders";
import { configureApi } from "../api";
import { ConfigError, readConfig } from "../config";
import { toInlineKeyboard } from "../keyboard";
import { reminderButtons, reminderMessage } from "../messages";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const { values, positionals } = parseArgs({
    options: { event: { type: "string" }, offset: { type: "string" } },
    allowPositionals: true,
  });
  // PowerShell drops the "--", so npm keeps the options for itself: accept "<slug> <offset>" too.
  const slug = values.event ?? positionals[0];
  const rawOffset = values.offset ?? positionals[1];
  const offsets = REMINDER_OFFSETS_DAYS.join("|");
  if (!slug || !rawOffset) fail(`Usage: npm run reminders:test -- --event <slug> --offset ${offsets}`);
  const offset = Number(rawOffset);
  if (!(REMINDER_OFFSETS_DAYS as readonly number[]).includes(offset)) fail(`--offset must be one of ${offsets} (got "${rawOffset}")`);

  let config;
  try {
    config = readConfig(process.env);
  } catch (err) {
    if (err instanceof ConfigError) fail(err.message);
    throw err;
  }
  if (config.adminChatIds.length === 0) fail("ADMIN_CHAT_IDS is empty. Add your chat id to .env (see .env.example).");

  const db = getPrisma();
  try {
    const row = await db.event.findUnique({ where: { slug } });
    if (!row) {
      const slugs = (await db.event.findMany({ select: { slug: true }, orderBy: { startsAt: "asc" } })).map((e) => e.slug);
      fail(`No event with slug "${slug}". Slugs: ${slugs.join(", ")}`);
    }
    if (!row.published) console.warn(`Note: "${row.slug}" is not published; real reminders would not be sent for it.`);

    const api = new Api(config.token);
    configureApi(api);
    const text = reminderMessage(toJubileeEvent(row), offset as ReminderOffsetDays);
    const keyboard = toInlineKeyboard(reminderButtons(config.webAppUrl));

    let failures = 0;
    for (const chatId of config.adminChatIds) {
      try {
        await api.sendMessage(chatId, text, { parse_mode: "HTML", reply_markup: keyboard, link_preview_options: { is_disabled: true } });
        console.log(`Sent ${row.slug} -${offset}d to chat ${chatId}.`);
      } catch (err) {
        failures++;
        console.error(`Could not send to chat ${chatId}: ${String(err)}`);
      }
    }
    console.log("No ReminderLog row was written.");
    if (failures > 0) process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
