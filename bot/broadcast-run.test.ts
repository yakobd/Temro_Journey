/**
 * Sending committee messages (fake database and Telegram): audiences fixed at the start,
 * exactly one send per person, claims released on temporary errors, blocked users set
 * inactive, quiet hours respected, cancelled messages never sent.
 */

import { GrammyError, HttpError, type Api } from "grammy";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client";
import { BROADCAST_HEADER } from "../src/lib/broadcast";
import { addisInstant } from "../src/lib/ethiopian-date";
import { runBroadcasts, STALE_CLAIM_MS } from "./broadcast-run";

vi.mock("./log", () => ({ log: { info: () => {}, warn: () => {}, error: () => {} } }));

const NOON = addisInstant({ year: 2026, month: 12, day: 10 }, 12, 0);
const NIGHT = addisInstant({ year: 2026, month: 12, day: 10 }, 22, 0);

interface Sub {
  id: number;
  chatId: bigint;
  active: boolean;
  subscribedAll: boolean;
  chosen: number[];
}
interface Bc {
  id: number;
  text: string;
  audience: string;
  audienceEventId: number | null;
  audienceSubscriberId: number | null;
  button: string | null;
  buttonEventId: number | null;
  status: string;
  createdAt: Date;
  startedAt?: Date | null;
  finishedAt?: Date | null;
}
interface Delivery {
  id: number;
  broadcastId: number;
  subscriberId: number;
  status: string;
  updatedAt: Date;
}

const sub = (id: number, over: Partial<Sub> = {}): Sub => ({ id, chatId: BigInt(1000 + id), active: true, subscribedAll: false, chosen: [], ...over });
const bc = (id: number, over: Partial<Bc> = {}): Bc => ({
  id,
  text: "ሰላም ለኹላችኹም",
  audience: "all",
  audienceEventId: null,
  audienceSubscriberId: null,
  button: null,
  buttonEventId: null,
  status: "queued",
  createdAt: new Date(NOON - 60_000 * id),
  ...over,
});

type Where = Record<string, unknown>;

/** Just enough of Prisma for runBroadcasts, over arrays. */
function fakeDb(subs: Sub[], broadcasts: Bc[], deliveries: Delivery[] = []) {
  let nextId = deliveries.reduce((m, d) => Math.max(m, d.id), 0) + 1;
  const statusMatches = (s: string, w: unknown) =>
    w === undefined || (typeof w === "string" ? s === w : ((w as { in: string[] }).in ?? []).includes(s));

  const subMatches = (s: Sub, w: Where) => {
    if (w.active !== undefined && s.active !== w.active) return false;
    if (w.id !== undefined && s.id !== w.id) return false;
    if (w.OR) {
      const or = w.OR as Where[];
      return or.some((c) =>
        c.subscribedAll ? s.subscribedAll : s.chosen.includes(((c.subscriptions as Where).some as { eventId: number }).eventId),
      );
    }
    return true;
  };
  const deliveryMatches = (d: Delivery, w: Where) =>
    (w.id === undefined || d.id === w.id) &&
    (w.broadcastId === undefined || d.broadcastId === w.broadcastId) &&
    statusMatches(d.status, w.status) &&
    (w.updatedAt === undefined || d.updatedAt < (w.updatedAt as { lt: Date }).lt);

  const db = {
    broadcast: {
      findMany: async ({ where }: { where: Where }) =>
        broadcasts
          .filter((b) => statusMatches(b.status, where.status))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((b) => ({ ...b, buttonEvent: b.buttonEventId ? { slug: "yaredawi-zema" } : null, audienceEvent: b.audienceEventId ? { shortTitle: "ያሬዳዊ ዜማ" } : null })),
      updateMany: async ({ where, data }: { where: Where; data: Partial<Bc> }) => {
        const rows = broadcasts.filter((b) => b.id === where.id && statusMatches(b.status, where.status));
        for (const b of rows) Object.assign(b, data);
        return { count: rows.length };
      },
    },
    subscriber: {
      findMany: async ({ where }: { where: Where }) => subs.filter((s) => subMatches(s, where)).map((s) => ({ id: s.id })),
      update: async ({ where, data }: { where: { id: number }; data: Partial<Sub> }) => Object.assign(subs.find((s) => s.id === where.id)!, data),
    },
    broadcastDelivery: {
      createMany: async ({ data }: { data: { broadcastId: number; subscriberId: number }[] }) => {
        for (const d of data) {
          if (deliveries.some((x) => x.broadcastId === d.broadcastId && x.subscriberId === d.subscriberId)) continue;
          deliveries.push({ id: nextId++, ...d, status: "pending", updatedAt: new Date(NOON) });
        }
        return { count: data.length };
      },
      findMany: async ({ where }: { where: Where }) =>
        deliveries
          .filter((d) => deliveryMatches(d, where))
          .map((d) => {
            const s = subs.find((x) => x.id === d.subscriberId)!;
            return { ...d, subscriber: { id: s.id, chatId: s.chatId } };
          }),
      updateMany: async ({ where, data }: { where: Where; data: Partial<Delivery> }) => {
        const rows = deliveries.filter((d) => deliveryMatches(d, where));
        for (const d of rows) Object.assign(d, data, { updatedAt: new Date(NOON) });
        return { count: rows.length };
      },
      update: async ({ where, data }: { where: { id: number }; data: Partial<Delivery> }) =>
        Object.assign(deliveries.find((d) => d.id === where.id)!, data),
      count: async ({ where }: { where: Where }) => deliveries.filter((d) => deliveryMatches(d, where)).length,
      groupBy: async ({ where }: { where: Where }) => {
        const counts = new Map<string, number>();
        for (const d of deliveries.filter((x) => deliveryMatches(x, where))) counts.set(d.status, (counts.get(d.status) ?? 0) + 1);
        return [...counts].map(([status, n]) => ({ status, _count: { _all: n } }));
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  return { db: db as unknown as PrismaClient, subs, broadcasts, deliveries };
}

const telegramError = (code: number, description: string) =>
  new GrammyError(`Call to 'sendMessage' failed! (${code}: ${description})`, { ok: false, error_code: code, description }, "sendMessage", {});

/** Telegram: per chat id, what happens on send. Records every send. */
function fakeApi(outcomes: Record<number, "blocked" | "temporary" | "permanent"> = {}) {
  const sent: { chatId: number; text: string; options: Record<string, unknown> }[] = [];
  const api = {
    sendMessage: async (chatId: number, text: string, options: Record<string, unknown>) => {
      const o = outcomes[chatId];
      if (o === "blocked") throw telegramError(403, "Forbidden: bot was blocked by the user");
      if (o === "temporary") throw new HttpError("Network request for 'sendMessage' failed!", new Error("ECONNRESET"));
      if (o === "permanent") throw telegramError(400, "Bad Request: message is too long");
      sent.push({ chatId, text, options });
      return {};
    },
  };
  return { api: api as unknown as Api, sent };
}

const run = (db: PrismaClient, api: Api, now = NOON, webAppUrl: string | null = "https://80th.temro.org") =>
  runBroadcasts({ db, api, webAppUrl, now, clock: () => now });

describe("runBroadcasts", () => {
  it("sends to everyone active, once, with the header, then reports it done", async () => {
    const f = fakeDb([sub(1), sub(2), sub(3, { active: false })], [bc(1)]);
    const t = fakeApi();
    const r = await run(f.db, t.api);
    expect(t.sent.map((s) => s.chatId)).toEqual([1001, 1002]);
    expect(t.sent[0].text).toBe(`<b>${BROADCAST_HEADER}</b>\n\nሰላም ለኹላችኹም`);
    expect(t.sent[0].options.parse_mode).toBe("HTML");
    expect(r).toMatchObject({ started: [1], sent: 2, failed: 0, blocked: 0, released: 0 });
    expect(r.finished).toEqual([{ id: 1, audience: "all", audienceEventShortTitle: null, counts: { sent: 2, failed: 0, blocked: 0, waiting: 0 } }]);
    expect(f.broadcasts[0].status).toBe("done");

    // A second run sends nothing again.
    const again = await run(f.db, t.api);
    expect(t.sent).toHaveLength(2);
    expect(again.finished).toEqual([]);
  });

  it("a program's audience: those who chose it and the all-programs subscribers", async () => {
    const f = fakeDb(
      [sub(1, { chosen: [5] }), sub(2, { subscribedAll: true }), sub(3, { chosen: [6] }), sub(4, { chosen: [5], active: false })],
      [bc(1, { audience: "event", audienceEventId: 5, button: "event", buttonEventId: 5 })],
    );
    const t = fakeApi();
    const r = await run(f.db, t.api);
    expect(t.sent.map((s) => s.chatId)).toEqual([1001, 1002]);
    expect(r.finished[0].audienceEventShortTitle).toBe("ያሬዳዊ ዜማ");
    expect(JSON.stringify(t.sent[0].options.reply_markup)).toContain("https://80th.temro.org/events/yaredawi-zema");
  });

  it("one person", async () => {
    const f = fakeDb([sub(1), sub(2)], [bc(1, { audience: "person", audienceSubscriberId: 2 })]);
    const t = fakeApi();
    await run(f.db, t.api);
    expect(t.sent.map((s) => s.chatId)).toEqual([1002]);
  });

  it("fixes the audience when sending starts: later subscribers do not get it", async () => {
    const f = fakeDb([sub(1), sub(2)], [bc(1)]);
    const t = fakeApi({ 1002: "temporary" });
    await run(f.db, t.api);
    f.subs.push(sub(3));
    await run(f.db, fakeApi().api);
    expect(f.deliveries.map((d) => d.subscriberId).sort()).toEqual([1, 2]);
  });

  it("releases the claim on a temporary error and sends on the next run", async () => {
    const f = fakeDb([sub(1), sub(2)], [bc(1)]);
    const first = await run(f.db, fakeApi({ 1002: "temporary" }).api);
    expect(first).toMatchObject({ sent: 1, released: 1, finished: [] });
    expect(f.broadcasts[0].status).toBe("sending");
    expect(f.deliveries.find((d) => d.subscriberId === 2)!.status).toBe("pending");

    const t = fakeApi();
    const second = await run(f.db, t.api);
    expect(t.sent.map((s) => s.chatId)).toEqual([1002]);
    expect(second.finished[0].counts).toEqual({ sent: 2, failed: 0, blocked: 0, waiting: 0 });
  });

  it("blocked: recorded, and the subscriber is set inactive; other errors fail once", async () => {
    const f = fakeDb([sub(1), sub(2), sub(3)], [bc(1)]);
    const r = await run(f.db, fakeApi({ 1001: "blocked", 1003: "permanent" }).api);
    expect(r).toMatchObject({ sent: 1, blocked: 1, failed: 1 });
    expect(f.subs[0].active).toBe(false);
    expect(f.subs[2].active).toBe(true);
    expect(r.finished[0].counts).toEqual({ sent: 1, failed: 1, blocked: 1, waiting: 0 });
  });

  it("never sends a delivery claimed by another run", async () => {
    const f = fakeDb([sub(1), sub(2)], [bc(1, { status: "sending" })], [
      { id: 1, broadcastId: 1, subscriberId: 1, status: "sending", updatedAt: new Date(NOON - 60_000) },
      { id: 2, broadcastId: 1, subscriberId: 2, status: "pending", updatedAt: new Date(NOON) },
    ]);
    const t = fakeApi();
    const r = await run(f.db, t.api);
    expect(t.sent.map((s) => s.chatId)).toEqual([1002]);
    // Still one in flight elsewhere: not done yet.
    expect(r.finished).toEqual([]);
  });

  it("a claim left by a crashed process is marked failed, never sent twice", async () => {
    const f = fakeDb([sub(1)], [bc(1, { status: "sending" })], [
      { id: 1, broadcastId: 1, subscriberId: 1, status: "sending", updatedAt: new Date(NOON - STALE_CLAIM_MS - 1) },
    ]);
    const t = fakeApi();
    const r = await run(f.db, t.api);
    expect(t.sent).toEqual([]);
    expect(r.finished[0].counts).toEqual({ sent: 0, failed: 1, blocked: 0, waiting: 0 });
  });

  it("quiet hours: a message queued at 22:00 waits, and goes out after 07:00", async () => {
    const f = fakeDb([sub(1)], [bc(1)]);
    const t = fakeApi();
    const night = await run(f.db, t.api, NIGHT);
    expect(night.quiet).toBe(true);
    expect(t.sent).toEqual([]);
    expect(f.broadcasts[0].status).toBe("queued");

    const early = await run(f.db, t.api, addisInstant({ year: 2026, month: 12, day: 11 }, 6, 59));
    expect(early.quiet).toBe(true);
    const morning = await run(f.db, t.api, addisInstant({ year: 2026, month: 12, day: 11 }, 7, 0));
    expect(morning.sent).toBe(1);
  });

  it("stops claiming when 21:00 comes mid-run, and goes on in the morning", async () => {
    const f = fakeDb([sub(1), sub(2), sub(3)], [bc(1)]);
    const t = fakeApi();
    let calls = 0;
    const almost = addisInstant({ year: 2026, month: 12, day: 10 }, 20, 59);
    // The clock passes 21:00 after the first claim check.
    const r = await runBroadcasts({ db: f.db, api: t.api, webAppUrl: null, now: almost, clock: () => (calls++ < 2 ? almost : NIGHT), concurrency: 1 });
    expect(r.sent).toBe(1);
    expect(f.deliveries.filter((d) => d.status === "pending")).toHaveLength(2);
    expect(f.broadcasts[0].status).toBe("sending");
  });

  it("a cancelled message is never started or sent", async () => {
    const f = fakeDb([sub(1)], [bc(1, { status: "cancelled" })]);
    const t = fakeApi();
    const r = await run(f.db, t.api);
    expect(t.sent).toEqual([]);
    expect(r.started).toEqual([]);
    expect(f.deliveries).toEqual([]);
  });

  it("no button without a public https address", async () => {
    const f = fakeDb([sub(1)], [bc(1, { button: "map" })]);
    const t = fakeApi();
    await run(f.db, t.api, NOON, "http://localhost:3000");
    expect(t.sent[0].options.reply_markup).toBeUndefined();
  });

  it("an audience with nobody left finishes at once with zero counts", async () => {
    const f = fakeDb([sub(1, { active: false })], [bc(1)]);
    const r = await run(f.db, fakeApi().api);
    expect(r.finished[0].counts).toEqual({ sent: 0, failed: 0, blocked: 0, waiting: 0 });
  });
});
