/**
 * Graceful shutdown: a reminder run that is told to stop claims nothing new,
 * finishes the sends it claimed, and releases the claims of sends it has to cancel.
 */

import { HttpError, type Api } from "grammy";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client";
import { addisInstant } from "../src/lib/ethiopian-date";
import { EVENT_SEEDS } from "../src/lib/events-json";
import { runReminders, type RunResult } from "./reminder-run";
import { startReminderScheduler } from "./scheduler";

vi.mock("./log", () => ({ log: { info: () => {}, warn: () => {}, error: () => {} } }));

// yaredawi-zema (Sunday 2026-12-20): its 14-day reminder is due on Sunday 2026-12-06 at 09:00 Addis.
const ZEMA = {
  ...EVENT_SEEDS.find((e) => e.slug === "yaredawi-zema")!,
  id: 3,
  published: true,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};
const NOW = addisInstant({ year: 2026, month: 12, day: 6 }, 9, 0);
const EARLY = new Date(addisInstant({ year: 2026, month: 11, day: 1 }, 12, 0));

const subscriber = (id: number) => ({
  id,
  telegramUserId: BigInt(1000 + id),
  chatId: BigInt(1000 + id),
  firstName: `S${id}`,
  username: null,
  subscribedAll: true,
  subscribedAllAt: EARLY,
  active: true,
  createdAt: EARLY,
  updatedAt: EARLY,
});

interface LogRow {
  id: number;
  subscriberId: number;
  eventId: number;
  offsetDays: number;
}

function fakeDb(subscriberCount: number) {
  const logs: LogRow[] = [];
  let nextId = 1;
  const db = {
    event: { findMany: async () => [ZEMA] },
    subscriber: {
      findMany: async () => Array.from({ length: subscriberCount }, (_, i) => subscriber(i + 1)),
      update: async () => ({}),
    },
    subscription: { findMany: async () => [] },
    reminderLog: {
      findMany: async () => logs.map(({ subscriberId, eventId, offsetDays }) => ({ subscriberId, eventId, offsetDays })),
      create: async ({ data }: { data: Omit<LogRow, "id"> }) => {
        const row = { id: nextId++, ...data };
        logs.push(row);
        return { id: row.id };
      },
      deleteMany: async ({ where }: { where: { id: { in: number[] } } }) => {
        for (const id of where.id.in) logs.splice(logs.findIndex((l) => l.id === id), 1);
        return { count: where.id.in.length };
      },
    },
  };
  return { db: db as unknown as PrismaClient, logs };
}

/** An Api whose sends wait until released, and fail like grammY when their signal is aborted. */
function fakeApi() {
  const pending: { chatId: number; release: () => void }[] = [];
  const delivered: number[] = [];
  const sendMessage = (chatId: number, _text: string, _other: unknown, signal?: AbortSignal) =>
    new Promise((resolve, reject) => {
      const abort = () => reject(new HttpError("Network request for 'sendMessage' failed!", new Error("AbortError")));
      if (signal?.aborted) return abort();
      signal?.addEventListener("abort", abort);
      pending.push({
        chatId,
        release: () => {
          delivered.push(chatId);
          resolve({ message_id: 1 });
        },
      });
    });
  return { api: { sendMessage } as unknown as Api, pending, delivered };
}

/** Let pending promise callbacks run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("runReminders when the bot is shutting down", () => {
  it("finishes the claimed send and leaves the rest for the next run", async () => {
    const { db, logs } = fakeDb(3);
    const { api, pending, delivered } = fakeApi();
    const stop = new AbortController();
    const run = runReminders({ db, api, webAppUrl: null, now: NOW, concurrency: 1, stopClaiming: stop.signal });

    await vi.waitFor(() => expect(pending).toHaveLength(1));
    expect(logs).toHaveLength(1); // the first reminder is claimed and being sent
    stop.abort();
    pending[0].release();

    const result = await run;
    expect(result).toMatchObject({ due: 3, sent: 1, failed: 0, notStarted: 2 });
    expect(delivered).toEqual([1001]);
    expect(logs.map((l) => l.subscriberId)).toEqual([1]); // only the delivered one is logged
  });

  it("cancelled sends release their claims, so the next run sends them", async () => {
    const { db, logs } = fakeDb(2);
    const { api, pending } = fakeApi();
    const stop = new AbortController();
    const cancel = new AbortController();
    const run = runReminders({ db, api, webAppUrl: null, now: NOW, stopClaiming: stop.signal, abortSends: cancel.signal });

    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect(logs).toHaveLength(2);
    stop.abort();
    cancel.abort();

    const result = await run;
    expect(result).toMatchObject({ due: 2, sent: 0, failed: 2, notStarted: 0 });
    expect(logs).toEqual([]);

    // After the restart, the startup run sends both.
    const again = fakeApi();
    const rerun = runReminders({ db, api: again.api, webAppUrl: null, now: NOW + 60_000 });
    await vi.waitFor(() => expect(again.pending).toHaveLength(2));
    again.pending.forEach((p) => p.release());
    expect((await rerun).sent).toBe(2);
    expect(logs).toHaveLength(2);
  });
});

describe("scheduler.stop", () => {
  const options = {
    db: {} as PrismaClient,
    api: { sendMessage: async () => ({}) } as unknown as Api,
    webAppUrl: null,
    summaryChatIds: async () => [],
  };
  const result = (extra: Partial<RunResult> = {}): RunResult => ({
    now: NOW,
    due: 0,
    messages: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    newlyInactive: 0,
    alreadyClaimed: 0,
    notStarted: 0,
    ...extra,
  });

  it("returns at once when no run is going, and starts no run afterwards", async () => {
    const run = vi.fn(async () => result());
    const scheduler = startReminderScheduler({ ...options, run });
    expect(await scheduler.stop(1000)).toBe("idle");
    await scheduler.runNow("after stop");
    expect(run).not.toHaveBeenCalled();
  });

  it("waits for the run in progress, which sees the stop signal", async () => {
    let seen: AbortSignal | undefined;
    let finish = () => {};
    const run = vi.fn(
      (o: { stopClaiming?: AbortSignal }) =>
        new Promise<RunResult>((resolve) => {
          seen = o.stopClaiming;
          finish = () => resolve(result({ due: 3, sent: 1, notStarted: 2 }));
        }),
    );
    const scheduler = startReminderScheduler({ ...options, run });
    void scheduler.runNow("test");
    await flush();

    const stopped = scheduler.stop(1000);
    await flush();
    expect(seen?.aborted).toBe(true);
    finish();
    expect(await stopped).toBe("finished");
  });

  it("cancels the sends when the run takes too long", async () => {
    let cancel: AbortSignal | undefined;
    const run = vi.fn(
      (o: { abortSends?: AbortSignal }) =>
        new Promise<RunResult>((resolve) => {
          cancel = o.abortSends;
          cancel?.addEventListener("abort", () => resolve(result({ due: 1, failed: 1 })));
        }),
    );
    const scheduler = startReminderScheduler({ ...options, run });
    void scheduler.runNow("test");
    await flush();
    // Grace 5.05 s: the sends are cancelled after 50 ms (5 s are kept for releasing the claims).
    expect(await scheduler.stop(5_050)).toBe("cancelled");
    expect(cancel?.aborted).toBe(true);
  });

  it("gives up after the grace period if the run never ends", async () => {
    const run = vi.fn(() => new Promise<RunResult>(() => {}));
    const scheduler = startReminderScheduler({ ...options, run });
    void scheduler.runNow("test");
    await flush();
    vi.useFakeTimers();
    try {
      const stopped = scheduler.stop(30_000);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await stopped).toBe("timed out");
    } finally {
      vi.useRealTimers();
    }
  });
});
