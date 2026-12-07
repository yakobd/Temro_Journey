/**
 * Sending inbox replies (fake database and Telegram): each sent once, as a reply to the
 * subscriber's message; blocked subscribers set inactive; temporary errors retried; quiet hours
 * respected; interrupted claims marked failed; old messages purged.
 */

import { GrammyError, HttpError, type Api } from "grammy";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client";
import { addisInstant } from "../src/lib/ethiopian-date";
import { INBOX_RETENTION_MS } from "../src/lib/inbox";
import { STALE_CLAIM_MS } from "./broadcast-run";
import { purgeOldInbox, runInboxReplies } from "./inbox-run";

vi.mock("./log", () => ({ log: { info: () => {}, warn: () => {}, error: () => {} } }));

const NOON = addisInstant({ year: 2026, month: 12, day: 10 }, 12, 0);
const NIGHT = addisInstant({ year: 2026, month: 12, day: 10 }, 22, 0);

interface Reply {
  id: number;
  messageId: number;
  text: string;
  status: string;
  updatedAt: Date;
  sentAt?: Date | null;
}

function fakeDb(replies: Reply[], subscribers = [{ id: 1, chatId: BigInt(5001), active: true }]) {
  const messages = new Map([[10, { telegramMessageId: 77, subscriberId: 1 }]]);
  const match = (r: Reply, where: Record<string, unknown>) =>
    (where.id === undefined || r.id === where.id) &&
    (where.status === undefined || r.status === where.status) &&
    (where.updatedAt === undefined || r.updatedAt < (where.updatedAt as { lt: Date }).lt);
  const db = {
    inboxReply: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<Reply> }) => {
        const hit = replies.filter((r) => match(r, where));
        for (const r of hit) Object.assign(r, data);
        return { count: hit.length };
      },
      findMany: async ({ where }: { where: { status: string } }) =>
        replies
          .filter((r) => r.status === where.status)
          .sort((a, b) => a.id - b.id)
          .map((r) => {
            const m = messages.get(r.messageId)!;
            const s = subscribers.find((x) => x.id === m.subscriberId)!;
            return { ...r, message: { telegramMessageId: m.telegramMessageId, subscriber: { id: s.id, chatId: s.chatId } } };
          }),
      update: async ({ where, data }: { where: { id: number }; data: Partial<Reply> }) => {
        Object.assign(replies.find((r) => r.id === where.id)!, data);
      },
    },
    subscriber: {
      update: async ({ where, data }: { where: { id: number }; data: { active: boolean } }) => {
        Object.assign(subscribers.find((s) => s.id === where.id)!, data);
      },
    },
  };
  return { db: db as unknown as PrismaClient, subscribers };
}

const grammyError = (code: number, description: string) =>
  new GrammyError(`Call to 'sendMessage' failed! (${code}: ${description})`, { ok: false, error_code: code, description }, "sendMessage", {});

function fakeApi(fail?: () => Error) {
  const sent: { chatId: number; text: string; other: Record<string, unknown> }[] = [];
  const api = {
    sendMessage: async (chatId: number, text: string, other: Record<string, unknown>) => {
      if (fail) throw fail();
      sent.push({ chatId, text, other });
      return {};
    },
  };
  return { api: api as unknown as Api, sent };
}

const reply = (id: number, over: Partial<Reply> = {}): Reply => ({
  id,
  messageId: 10,
  text: "እናመሰግናለን፤ መርሐግብሩ በሰዓቱ ይጀመራል።",
  status: "queued",
  updatedAt: new Date(NOON - 60_000),
  ...over,
});

describe("runInboxReplies", () => {
  it("sends each queued reply once, quoting the subscriber's message", async () => {
    const replies = [reply(1), reply(2, { status: "sent" })];
    const { db } = fakeDb(replies);
    const { api, sent } = fakeApi();
    const r = await runInboxReplies({ db, api, now: NOON, clock: () => NOON });
    expect(r).toMatchObject({ quiet: false, sent: 1, failed: 0, blocked: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0].chatId).toBe(5001);
    expect(sent[0].text).toContain("የኮሚቴው መልስ");
    expect(sent[0].text).toContain("እናመሰግናለን");
    expect(sent[0].other.reply_parameters).toEqual({ message_id: 77, allow_sending_without_reply: true });
    expect(replies[0].status).toBe("sent");
    expect(replies[0].sentAt).toEqual(new Date(NOON));

    // A second run sends nothing more.
    await runInboxReplies({ db, api, now: NOON, clock: () => NOON });
    expect(sent).toHaveLength(1);
  });

  it("sends nothing during the quiet hours", async () => {
    const replies = [reply(1)];
    const { db } = fakeDb(replies);
    const { api, sent } = fakeApi();
    expect((await runInboxReplies({ db, api, now: NIGHT, clock: () => NIGHT })).quiet).toBe(true);
    expect(sent).toHaveLength(0);
    expect(replies[0].status).toBe("queued");
  });

  it("blocked: the reply is marked so and the subscriber set inactive", async () => {
    const replies = [reply(1)];
    const { db, subscribers } = fakeDb(replies);
    const { api } = fakeApi(() => grammyError(403, "Forbidden: bot was blocked by the user"));
    const r = await runInboxReplies({ db, api, now: NOON, clock: () => NOON });
    expect(r.blocked).toBe(1);
    expect(replies[0].status).toBe("blocked");
    expect(subscribers[0].active).toBe(false);
  });

  it("a temporary error puts the reply back in the queue; a permanent one fails it", async () => {
    const replies = [reply(1)];
    const { db } = fakeDb(replies);
    const temp = fakeApi(() => new HttpError("Network request for 'sendMessage' failed!", new Error("ECONNRESET")));
    expect((await runInboxReplies({ db, api: temp.api, now: NOON, clock: () => NOON })).released).toBe(1);
    expect(replies[0].status).toBe("queued");
    const bad = fakeApi(() => grammyError(400, "Bad Request: message is too long"));
    expect((await runInboxReplies({ db, api: bad.api, now: NOON, clock: () => NOON })).failed).toBe(1);
    expect(replies[0].status).toBe("failed");
  });

  it("a claim left by a dead process becomes failed, never sent twice", async () => {
    const replies = [reply(1, { status: "sending", updatedAt: new Date(NOON - STALE_CLAIM_MS - 1) }), reply(2, { status: "sending", updatedAt: new Date(NOON - 1000) })];
    const { db } = fakeDb(replies);
    const { api, sent } = fakeApi();
    await runInboxReplies({ db, api, now: NOON, clock: () => NOON });
    expect(replies.map((r) => r.status)).toEqual(["failed", "sending"]);
    expect(sent).toHaveLength(0);
  });

  it("stops claiming when the quiet hours begin mid-run", async () => {
    const replies = [reply(1), reply(2)];
    const { db } = fakeDb(replies);
    const { api, sent } = fakeApi();
    const times = [NOON, NIGHT];
    await runInboxReplies({ db, api, now: NOON, clock: () => times.shift() ?? NIGHT });
    expect(sent).toHaveLength(1);
    expect(replies[1].status).toBe("queued");
  });
});

describe("purgeOldInbox", () => {
  it("deletes messages older than ninety days", async () => {
    let cutoff: Date | undefined;
    const db = {
      inboxMessage: {
        deleteMany: async ({ where }: { where: { createdAt: { lt: Date } } }) => {
          cutoff = where.createdAt.lt;
          return { count: 3 };
        },
      },
    } as unknown as PrismaClient;
    expect(await purgeOldInbox(db, NOON)).toBe(3);
    expect(cutoff).toEqual(new Date(NOON - INBOX_RETENTION_MS));
  });
});
