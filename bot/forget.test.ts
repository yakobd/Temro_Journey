/**
 * /forget, the heartbeat and the admin list as the bot reads them (fake database).
 * The cascade itself (subscriptions, reminder logs, deliveries) is the database's job:
 * onDelete: Cascade in prisma/schema.prisma, checked below so nobody removes it unnoticed.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/generated/prisma/client";
import { allAdminIds, roleOf, summaryRecipients } from "../src/lib/admin/roles-db";
import { writeHeartbeat } from "./heartbeat";
import { forgetSubscriber } from "./store";

vi.mock("./log", () => ({ log: { info: () => {}, warn: () => {}, error: () => {} } }));

describe("/forget", () => {
  function fakeDb(subscribers: number[]) {
    const calls: string[] = [];
    const db = {
      subscriber: {
        deleteMany: ({ where }: { where: { telegramUserId: bigint } }) => {
          calls.push(`subscriber ${where.telegramUserId}`);
          const before = subscribers.length;
          subscribers = subscribers.filter((s) => BigInt(s) !== where.telegramUserId);
          return { count: before - subscribers.length };
        },
      },
      adminLoginToken: {
        deleteMany: ({ where }: { where: { telegramUserId: bigint } }) => {
          calls.push(`tokens ${where.telegramUserId}`);
          return { count: 0 };
        },
      },
      $transaction: async (ops: unknown[]) => Promise.all(ops),
    };
    return { db: db as unknown as PrismaClient, calls, left: () => subscribers };
  }

  it("deletes the subscriber and their login links, in one transaction", async () => {
    const f = fakeDb([42, 43]);
    expect(await forgetSubscriber(f.db, 42)).toBe(true);
    expect(f.left()).toEqual([43]);
    expect(f.calls).toEqual(["subscriber 42", "tokens 42"]);
  });

  it("says so when there was nothing to delete", async () => {
    const f = fakeDb([]);
    expect(await forgetSubscriber(f.db, 42)).toBe(false);
  });

  it("everything about a subscriber goes with them (cascade in the schema)", () => {
    const schema = readFileSync(join(process.cwd(), "prisma", "schema.prisma"), "utf8");
    for (const model of ["Subscription", "ReminderLog", "BroadcastDelivery", "Rsvp", "InboxMessage"]) {
      const body = schema.slice(schema.indexOf(`model ${model} {`));
      const block = body.slice(0, body.indexOf("\n}"));
      expect(block, model).toMatch(/subscriber\s+Subscriber\s+@relation\(fields: \[subscriberId\], references: \[id\], onDelete: Cascade\)/);
    }
    // Replies go with the inbox message they answer.
    const reply = schema.slice(schema.indexOf("model InboxReply {"));
    expect(reply.slice(0, reply.indexOf("\n}"))).toMatch(/message\s+InboxMessage\s+@relation\(fields: \[messageId\], references: \[id\], onDelete: Cascade\)/);
    // A one-person message keeps its history, without the person.
    expect(schema).toMatch(/audienceSubscriber\s+Subscriber\?\s+@relation\(fields: \[audienceSubscriberId\], references: \[id\], onDelete: SetNull\)/);
  });
});

describe("heartbeat", () => {
  it("rewrites the single row", async () => {
    const upsert = vi.fn(async () => ({}));
    const now = new Date("2026-12-06T09:00:00Z");
    const started = new Date("2026-12-06T08:00:00Z");
    await writeHeartbeat({ botHeartbeat: { upsert } } as unknown as PrismaClient, now, started);
    expect(upsert).toHaveBeenCalledWith({ where: { id: 1 }, create: { id: 1, at: now, startedAt: started }, update: { at: now, startedAt: started } });
  });
});

describe("admin list from the database", () => {
  const rows = [
    { telegramUserId: BigInt(5), canEditPrograms: true, canSendMessages: false, receivesSummaries: false },
    { telegramUserId: BigInt(6), canEditPrograms: false, canSendMessages: true, receivesSummaries: true },
  ];
  const db = {
    adminUser: {
      findUnique: async ({ where }: { where: { telegramUserId: bigint } }) => rows.find((r) => r.telegramUserId === where.telegramUserId) ?? null,
      findMany: async ({ where }: { where?: { receivesSummaries?: boolean } } = {}) =>
        rows.filter((r) => where?.receivesSummaries === undefined || r.receivesSummaries === where.receivesSummaries),
    },
  } as unknown as PrismaClient;

  it("owners plus dashboard admins may sign in; removed ones may not", async () => {
    expect(await allAdminIds(db, [1, 5])).toEqual([1, 5, 6]);
    expect(await roleOf(db, 1, [1])).toEqual({ kind: "owner" });
    expect(await roleOf(db, 6, [1])).toEqual({ kind: "admin", canEditPrograms: false, canSendMessages: true, receivesSummaries: true });
    expect(await roleOf(db, 7, [1])).toBeNull();
  });

  it("summaries go to owners and admins who asked", async () => {
    expect(await summaryRecipients(db, [1])).toEqual([1, 6]);
  });
});
