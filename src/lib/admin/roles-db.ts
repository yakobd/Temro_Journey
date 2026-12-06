/**
 * The admin list from the database, combined with the owners from ADMIN_CHAT_IDS. Shared by the
 * web app (every admin request) and the bot (/admin, summaries), so no "server-only" here.
 */

import type { PrismaClient } from "../../generated/prisma/client";
import { resolveRole, summaryChatIds, type AdminRole } from "./permissions";

/** A user's role right now: owner, admin (with their permissions) or null. */
export async function roleOf(db: PrismaClient, userId: number, ownerIds: readonly number[]): Promise<AdminRole | null> {
  const owner = resolveRole(userId, ownerIds, null);
  if (owner || userId <= 0) return owner;
  const row = await db.adminUser.findUnique({ where: { telegramUserId: BigInt(userId) } });
  return resolveRole(userId, ownerIds, row);
}

/** Every user who may sign in: the owners and the admins. */
export async function allAdminIds(db: PrismaClient, ownerIds: readonly number[]): Promise<number[]> {
  const rows = await db.adminUser.findMany({ select: { telegramUserId: true } });
  const ids = [...ownerIds];
  for (const r of rows) {
    const id = Number(r.telegramUserId);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** Chats that get the bot's summaries: owners, plus admins with receivesSummaries. */
export async function summaryRecipients(db: PrismaClient, ownerIds: readonly number[]): Promise<number[]> {
  const rows = await db.adminUser.findMany({ where: { receivesSummaries: true }, select: { telegramUserId: true, receivesSummaries: true } });
  return summaryChatIds(
    ownerIds,
    rows.map((r) => ({ telegramUserId: Number(r.telegramUserId), receivesSummaries: r.receivesSummaries })),
  );
}
