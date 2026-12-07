/**
 * Combined reminders in a real run (fake database and Telegram): several
 * reminders for one subscriber at one send time go out as one message, and
 * their ReminderLog claims are kept or released together.
 */

import { GrammyError, type Api } from "grammy";
import { describe, expect, it, vi } from "vitest";
import { Prisma, type PrismaClient } from "../src/generated/prisma/client";
import { addisInstant } from "../src/lib/ethiopian-date";
import { EVENT_SEEDS } from "../src/lib/events-json";
import { runReminders } from "./reminder-run";

vi.mock("./log", () => ({ log: { info: () => {}, warn: () => {}, error: () => {} } }));

// Consecutive Sundays in የካቲት: on Sunday 2027-02-07 at 09:00 Addis, children-and-parents
// (2027-02-14) is one week away and fundraising (2027-02-21) two weeks away.
const event = (slug: string, id: number) => ({
  ...EVENT_SEEDS.find((e) => e.slug === slug)!,
  id,
  published: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});
const CHILDREN = event("children-and-parents", 7);
const FUNDRAISING = event("fundraising", 8);
const NOW = addisInstant({ year: 2027, month: 2, day: 7 }, 9, 0);
const EARLY = new Date(addisInstant({ year: 2026, month: 11, day: 1 }, 12, 0));

const SUBSCRIBER = {
  id: 1,
  telegramUserId: BigInt(1001),
  chatId: BigInt(1001),
  firstName: "S1",
  username: null,
  subscribedAll: true,
  subscribedAllAt: EARLY,
  active: true,
  createdAt: EARLY,
  updatedAt: EARLY,
};

interface LogRow {
  id: number;
  subscriberId: number;
  eventId: number;
  offsetDays: number;
}

/**
 * `claimedElsewhere`: rows another run inserted after this run read the logs,
 * so this run's dueReminders still lists them, but its insert hits the unique constraint.
 */
function fakeDb(claimedElsewhere: Omit<LogRow, "id">[] = [], going: number[] = []) {
  const logs: LogRow[] = claimedElsewhere.map((l, i) => ({ id: 100 + i, ...l }));
  const visible = new Set<number>();
  let nextId = 1;
  const inactive: number[] = [];
  const db = {
    event: { findMany: async () => [CHILDREN, FUNDRAISING] },
    subscriber: {
      findMany: async () => [SUBSCRIBER],
      update: async ({ where }: { where: { id: number } }) => {
        inactive.push(where.id);
        return {};
      },
    },
    subscription: { findMany: async () => [] },
    rsvp: { findMany: async () => going.map((eventId) => ({ eventId })) },
    reminderLog: {
      findMany: async () => logs.filter((l) => visible.has(l.id)),
      create: async ({ data }: { data: Omit<LogRow, "id"> }) => {
        const taken = logs.some(
          (l) => l.subscriberId === data.subscriberId && l.eventId === data.eventId && l.offsetDays === data.offsetDays,
        );
        if (taken) throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
        const row = { id: nextId++, ...data };
        logs.push(row);
        visible.add(row.id);
        return { id: row.id };
      },
      deleteMany: async ({ where }: { where: { id: { in: number[] } } }) => {
        for (const id of where.id.in) logs.splice(logs.findIndex((l) => l.id === id), 1);
        return { count: where.id.in.length };
      },
    },
  };
  return { db: db as unknown as PrismaClient, logs, inactive };
}

function fakeApi(fail?: Error) {
  const sent: { chatId: number; text: string; other?: { reply_markup?: { inline_keyboard: { text: string; callback_data?: string }[][] } } }[] = [];
  const sendMessage = async (chatId: number, text: string, other?: (typeof sent)[number]["other"]) => {
    if (fail) throw fail;
    sent.push({ chatId, text, other });
    return { message_id: sent.length };
  };
  return { api: { sendMessage } as unknown as Api, sent };
}

const tgError = (code: number, description: string) =>
  new GrammyError(`Call to 'sendMessage' failed! (${code}: ${description})`, { ok: false, error_code: code, description }, "sendMessage", {});

const offsets = (logs: LogRow[]) => logs.map((l) => `${l.eventId}/${l.offsetDays}`).sort();

describe("runReminders: several reminders at one send time", () => {
  it("sends one message listing both, and logs each reminder", async () => {
    const { db, logs } = fakeDb();
    const { api, sent } = fakeApi();
    const result = await runReminders({ db, api, webAppUrl: null, now: NOW });

    expect(result).toMatchObject({ due: 2, sent: 2, messages: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain("የሁለት መርሐግብሮች ማሳሰቢያ");
    // Soonest program first.
    expect(sent[0].text.indexOf("አንድ ሳምንት ቀረው")).toBeLessThan(sent[0].text.indexOf("ሁለት ሳምንት ቀረው"));
    expect(sent[0].text.indexOf(CHILDREN.title)).toBeLessThan(sent[0].text.indexOf(FUNDRAISING.title));
    expect(offsets(logs)).toEqual(["7/7", "8/14"]);
  });

  it("carries an «እገኛለሁ» toggle per program, showing what the person already said", async () => {
    const { db } = fakeDb([], [CHILDREN.id]);
    const { api, sent } = fakeApi();
    await runReminders({ db, api, webAppUrl: null, now: NOW });
    const buttons = sent[0].other!.reply_markup!.inline_keyboard.flat();
    expect(buttons.find((b) => b.callback_data === `rv:${CHILDREN.id}`)!.text).toBe(`✅ እገኛለሁ · ${CHILDREN.shortTitle}`);
    expect(buttons.find((b) => b.callback_data === `rv:${FUNDRAISING.id}`)!.text).toBe(`🙋 እገኛለሁ · ${FUNDRAISING.shortTitle}`);
  });

  it("partial claim: a reminder another run already claimed is left out of the message", async () => {
    const { db, logs } = fakeDb([{ subscriberId: 1, eventId: FUNDRAISING.id, offsetDays: 14 }]);
    const { api, sent } = fakeApi();
    const result = await runReminders({ db, api, webAppUrl: null, now: NOW });

    expect(result).toMatchObject({ due: 2, sent: 1, messages: 1, alreadyClaimed: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toContain(CHILDREN.title);
    expect(sent[0].text).not.toContain(FUNDRAISING.title);
    expect(sent[0].text).not.toContain("መርሐግብሮች ማሳሰቢያ"); // a single reminder looks as usual
    expect(offsets(logs)).toEqual(["7/7", "8/14"]);
  });

  it("all claimed elsewhere: nothing is sent", async () => {
    const { db } = fakeDb([
      { subscriberId: 1, eventId: CHILDREN.id, offsetDays: 7 },
      { subscriberId: 1, eventId: FUNDRAISING.id, offsetDays: 14 },
    ]);
    const { api, sent } = fakeApi();
    expect(await runReminders({ db, api, webAppUrl: null, now: NOW })).toMatchObject({ sent: 0, messages: 0, alreadyClaimed: 2 });
    expect(sent).toEqual([]);
  });

  it("temporary failure: releases every claim, so the next run sends the whole message", async () => {
    const { db, logs } = fakeDb();
    const result = await runReminders({ db, api: fakeApi(tgError(502, "Bad Gateway")).api, webAppUrl: null, now: NOW });
    expect(result).toMatchObject({ sent: 0, messages: 0, failed: 2 });
    expect(logs).toEqual([]);

    const retry = fakeApi();
    expect(await runReminders({ db, api: retry.api, webAppUrl: null, now: NOW + 30 * 60_000 })).toMatchObject({ sent: 2, messages: 1 });
    expect(retry.sent).toHaveLength(1);
  });

  it("blocked: keeps every claim and sets the subscriber inactive", async () => {
    const { db, logs, inactive } = fakeDb();
    const blocked = tgError(403, "Forbidden: bot was blocked by the user");
    const result = await runReminders({ db, api: fakeApi(blocked).api, webAppUrl: null, now: NOW });
    expect(result).toMatchObject({ sent: 0, newlyInactive: 1, failed: 0 });
    expect(offsets(logs)).toEqual(["7/7", "8/14"]);
    expect(inactive).toEqual([1]);
  });

  it("permanent failure: keeps every claim (retrying would fail the same way)", async () => {
    const { db, logs } = fakeDb();
    const bad = tgError(400, "Bad Request: can't parse entities");
    expect(await runReminders({ db, api: fakeApi(bad).api, webAppUrl: null, now: NOW })).toMatchObject({ sent: 0, failed: 2 });
    expect(offsets(logs)).toEqual(["7/7", "8/14"]);
  });
});
