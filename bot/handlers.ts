/**
 * The bot's commands and buttons. Works in private chats only; updates from
 * groups and channels are ignored.
 */

import { Bot, GrammyError, InlineKeyboard, type Context } from "grammy";
import type { PrismaClient, Subscriber } from "../src/generated/prisma/client";
import { isAdminUser } from "../src/lib/admin-ids";
import { createLoginToken, prismaTokenStore } from "../src/lib/admin/login-token";
import { allAdminIds } from "../src/lib/admin/roles-db";
import { getNextEvent } from "../src/lib/events";
import { parseStartPayload } from "../src/lib/start-payload";
import type { BotConfig } from "./config";
import { log } from "./log";
import {
  ADMIN_LOGIN_BUTTON,
  ADMIN_NOT_READY,
  BUTTONS,
  ERROR_MESSAGE,
  FORGET_BUTTONS,
  FORGET_CALLBACKS,
  FORGET_CONFIRM,
  FORGET_DONE,
  FORGET_KEPT,
  FORGET_NOTHING,
  HELP_MESSAGE,
  NO_UPCOMING,
  PROGRAM_GONE_TOAST,
  STOP_MESSAGE,
  adminLoginMessage,
  detailsButtons,
  myMessage,
  nextMessage,
  pickerText,
  subscribedAllMessage,
  subscribedEventMessage,
  toggledToast,
  welcomeMessage,
  type WelcomeNotice,
} from "./messages";
import { toInlineKeyboard } from "./keyboard";
import { encodeCallback, parseCallback, pickerPage, toggleSelection, type Selection } from "./picker";
import {
  deactivate,
  findSubscriber,
  forgetSubscriber,
  publishedEventBySlug,
  publishedEvents,
  saveSelection,
  selectionOf,
  upcomingOf,
  upsertSubscriber,
  type BotEvent,
  type TelegramUser,
} from "./store";

const HTML = { parse_mode: "HTML" } as const;
const EMPTY_SELECTION: Selection = { all: false, ids: new Set() };

function userOf(ctx: Context): TelegramUser {
  if (!ctx.from || !ctx.chat) throw new Error("Update without a user or chat");
  return { id: ctx.from.id, chatId: ctx.chat.id, firstName: ctx.from.first_name, username: ctx.from.username };
}

/** A short description of an update for the log (commands and buttons only, never message text). */
function describe(ctx: Context): string {
  const text = ctx.message?.text;
  if (text?.startsWith("/")) return text.split(/\s+/, 2).join(" ");
  if (ctx.callbackQuery?.data) return `button ${ctx.callbackQuery.data}`;
  if (ctx.message) return "message";
  return Object.keys(ctx.update).find((k) => k !== "update_id") ?? "update";
}

function isNotModified(err: unknown): boolean {
  return err instanceof GrammyError && err.description.includes("message is not modified");
}

export function createBot(config: BotConfig, db: PrismaClient): Bot {
  const bot = new Bot(config.token);

  bot.use(async (ctx, next) => {
    log.info(`#${ctx.update.update_id} user ${ctx.from?.id ?? "-"} ${ctx.chat?.type ?? ""}: ${describe(ctx)}`);
    await next();
  });

  const pm = bot.chatType("private");

  // -------------------------------------------------------------------------
  // Keyboards

  /** A program's confirmation, with "ዝርዝር ይመልከቱ" to its page when the site is on https. */
  function confirmationOptions(event: BotEvent) {
    const rows = detailsButtons(config.webAppUrl, [event]);
    return rows.length > 0 ? { ...HTML, reply_markup: toInlineKeyboard(rows) } : HTML;
  }

  function mainKeyboard(options: { all?: boolean } = {}): InlineKeyboard {
    const kb = new InlineKeyboard();
    if (options.all !== false) kb.text(BUTTONS.all, encodeCallback({ type: "all" })).row();
    kb.text(BUTTONS.pick, encodeCallback({ type: "pick" }));
    if (config.webAppUrl) kb.row().webApp(BUTTONS.map, config.webAppUrl);
    return kb;
  }

  // -------------------------------------------------------------------------
  // Actions shared by commands and buttons

  async function sendWelcome(ctx: Context, notice: WelcomeNotice = null) {
    const events = await publishedEvents(db);
    await ctx.reply(welcomeMessage(ctx.from?.first_name ?? "", events, notice), {
      ...HTML,
      reply_markup: mainKeyboard(),
    });
  }

  async function subscribeAll(ctx: Context, subscriber: Subscriber) {
    const now = Date.now();
    const before = await selectionOf(db, subscriber);
    await saveSelection(db, subscriber, before, { all: true, ids: before.ids }, new Date(now), true);
    const upcoming = upcomingOf(await publishedEvents(db), now);
    await ctx.reply(subscribedAllMessage(upcoming, now), { ...HTML, reply_markup: mainKeyboard({ all: false }) });
  }

  async function subscribeEvent(ctx: Context, subscriber: Subscriber, event: BotEvent) {
    const now = Date.now();
    const before = await selectionOf(db, subscriber);
    // Under "all" the program is already covered.
    if (!before.all && !before.ids.has(event.id)) {
      const after = { all: false, ids: new Set([...before.ids, event.id]) };
      await saveSelection(db, subscriber, before, after, new Date(now), true);
    }
    await ctx.reply(subscribedEventMessage(event, now), confirmationOptions(event));
  }

  async function showPicker(ctx: Context, mode: "send" | "edit", page: number, selection?: Selection) {
    const now = Date.now();
    const upcoming = upcomingOf(await publishedEvents(db), now);
    if (!selection) {
      const subscriber = await findSubscriber(db, userOf(ctx).id);
      selection = subscriber ? await selectionOf(db, subscriber) : EMPTY_SELECTION;
    }

    const text = upcoming.length > 0 ? pickerText(selection) : NO_UPCOMING;
    const markup = upcoming.length > 0 ? toInlineKeyboard(pickerPage(upcoming, selection, page).rows) : undefined;

    if (mode === "send") {
      await ctx.reply(text, { ...HTML, reply_markup: markup });
      return;
    }
    try {
      await ctx.editMessageText(text, { ...HTML, reply_markup: markup });
    } catch (err) {
      if (!isNotModified(err)) throw err;
    }
  }

  // -------------------------------------------------------------------------
  // Commands

  pm.command("start", async (ctx) => {
    const payload = parseStartPayload(ctx.match);
    const subscriber = await upsertSubscriber(db, userOf(ctx), true);

    if (payload.kind === "all") return subscribeAll(ctx, subscriber);

    let notice: WelcomeNotice = null;
    if (payload.kind === "event") {
      const event = await publishedEventBySlug(db, payload.slug);
      if (event && event.startsAt > Date.now()) return subscribeEvent(ctx, subscriber, event);
      notice = event ? "past-program" : "unknown-program";
    } else if (payload.kind === "invalid") {
      log.warn(`Unrecognised /start payload "${payload.raw}"`);
      notice = "unknown-program";
    }
    await sendWelcome(ctx, notice);
  });

  pm.command("next", async (ctx) => {
    const now = Date.now();
    const events = await publishedEvents(db);
    await ctx.reply(nextMessage(getNextEvent(now, events), now), HTML);
  });

  pm.command("my", async (ctx) => {
    const now = Date.now();
    const subscriber = await findSubscriber(db, userOf(ctx).id);
    if (!subscriber) return ctx.reply(myMessage({ kind: "unknown" }, now), HTML);
    if (!subscriber.active) return ctx.reply(myMessage({ kind: "stopped" }, now), HTML);

    const selection = await selectionOf(db, subscriber);
    const upcoming = upcomingOf(await publishedEvents(db), now);
    const state = selection.all
      ? ({ kind: "all", upcoming } as const)
      : ({ kind: "some", chosen: upcoming.filter((e) => selection.ids.has(e.id)) } as const);
    await ctx.reply(myMessage(state, now), { ...HTML, reply_markup: mainKeyboard({ all: !selection.all }) });
  });

  pm.command("stop", async (ctx) => {
    await deactivate(db, userOf(ctx).id);
    await ctx.reply(STOP_MESSAGE, HTML);
  });

  // /forget asks first; only the button deletes.
  pm.command("forget", async (ctx) => {
    await ctx.reply(FORGET_CONFIRM, {
      ...HTML,
      reply_markup: new InlineKeyboard().text(FORGET_BUTTONS.yes, FORGET_CALLBACKS.yes).row().text(FORGET_BUTTONS.no, FORGET_CALLBACKS.no),
    });
  });

  pm.callbackQuery(FORGET_CALLBACKS.yes, async (ctx) => {
    const deleted = await forgetSubscriber(db, ctx.from.id);
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(deleted ? FORGET_DONE : FORGET_NOTHING);
    // Only the fact, never who: the user id is already in the update line above.
    log.info(deleted ? "Subscriber deleted their data (/forget)." : "/forget: nothing stored.");
  });

  pm.callbackQuery(FORGET_CALLBACKS.no, async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(FORGET_KEPT);
  });

  // Admin login link, for owners (ADMIN_CHAT_IDS) and the admins added on the dashboard, read
  // from the database on every use. Anyone else falls through to the help text below, exactly
  // as for an unknown command, so the command stays unknown to them.
  pm.command("admin", async (ctx, next) => {
    const adminIds = await allAdminIds(db, config.adminChatIds);
    if (!isAdminUser(ctx.from.id, adminIds)) return next();
    if (!config.adminBaseUrl) {
      log.warn("/admin: no address for the admin page; set WEBAPP_URL.");
      return ctx.reply(ADMIN_NOT_READY);
    }
    const { token } = await createLoginToken(
      prismaTokenStore(db),
      { telegramUserId: ctx.from.id, firstName: ctx.from.first_name, username: ctx.from.username ?? null },
      Date.now(),
      adminIds,
    );
    const url = `${config.adminBaseUrl}/admin/login?token=${token}`;
    // No link preview: Telegram would fetch the page. (The token is only used by a POST anyway.)
    // URL buttons must be https, so the local dev link is text only.
    await ctx.reply(adminLoginMessage(url), {
      ...HTML,
      link_preview_options: { is_disabled: true },
      reply_markup: url.startsWith("https://") ? new InlineKeyboard().url(ADMIN_LOGIN_BUTTON, url) : undefined,
    });
    log.info(`Admin login link sent to user ${ctx.from.id}.`);
  });

  // -------------------------------------------------------------------------
  // Buttons

  pm.on("callback_query:data", async (ctx) => {
    const cb = parseCallback(ctx.callbackQuery.data);
    if (!cb || cb.type === "noop") return ctx.answerCallbackQuery();

    switch (cb.type) {
      case "all": {
        const subscriber = await upsertSubscriber(db, userOf(ctx), true);
        await ctx.answerCallbackQuery();
        return subscribeAll(ctx, subscriber);
      }
      case "pick":
        await ctx.answerCallbackQuery();
        return showPicker(ctx, "send", 0);
      case "page":
        await ctx.answerCallbackQuery();
        return showPicker(ctx, "edit", cb.page);
      case "toggle": {
        const now = Date.now();
        const upcoming = upcomingOf(await publishedEvents(db), now);
        const event = upcoming.find((e) => e.id === cb.eventId);
        const subscriber = await upsertSubscriber(db, userOf(ctx), false);
        const before = await selectionOf(db, subscriber);

        if (!event) {
          await ctx.answerCallbackQuery({ text: PROGRAM_GONE_TOAST });
          return showPicker(ctx, "edit", cb.page, before);
        }

        const { next, subscribed } = toggleSelection(
          before,
          event.id,
          upcoming.map((e) => e.id),
        );
        // Choosing a program turns reminders back on after /stop; removing one does not.
        await saveSelection(db, subscriber, before, next, new Date(now), subscribed);
        await ctx.answerCallbackQuery({ text: toggledToast(event, subscribed) });
        await showPicker(ctx, "edit", cb.page, next);
        if (subscribed) await ctx.reply(subscribedEventMessage(event, now), confirmationOptions(event));
        return;
      }
    }
  });

  // Anything else in a private chat: list the commands.
  pm.on("message", (ctx) => ctx.reply(HELP_MESSAGE));

  // -------------------------------------------------------------------------
  // Errors: log, tell the user if possible, keep polling.

  bot.catch(async ({ error, ctx }) => {
    log.error(`Update #${ctx.update.update_id} failed:`, error);
    try {
      if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: ERROR_MESSAGE, show_alert: true });
      else if (ctx.chat?.type === "private") await ctx.reply(ERROR_MESSAGE);
    } catch (replyError) {
      log.error("Could not tell the user about the error:", replyError);
    }
  });

  return bot;
}
