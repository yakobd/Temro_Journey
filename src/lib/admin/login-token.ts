/**
 * One-time admin login links. The bot's /admin command creates a token for an
 * admin; /admin/login exchanges it for a session. A token is valid for ten
 * minutes and works once. Only its SHA-256 hash is stored, so a database leak
 * does not leak working links.
 *
 * The storage is an interface so the rules can be tested without a database;
 * prismaTokenStore() is the real one.
 */

import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "../../generated/prisma/client";
import { isAdminUser } from "../admin-ids";

export const LOGIN_TOKEN_TTL_MS = 10 * 60_000;

export interface AdminIdentity {
  telegramUserId: number;
  firstName: string;
  username: string | null;
}

export interface StoredToken extends AdminIdentity {
  tokenHash: string;
  expiresAt: number;
  usedAt: number | null;
}

export interface TokenStore {
  insert(token: StoredToken): Promise<void>;
  findByHash(tokenHash: string): Promise<StoredToken | null>;
  /** Mark used only if still unused and unexpired; true if this call did it (so two tabs cannot both log in). */
  markUsed(tokenHash: string, now: number): Promise<boolean>;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** 256 random bits, URL-safe. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export class NotAnAdminError extends Error {}

/** Create a login token for an admin. Refuses anyone not in ADMIN_CHAT_IDS. */
export async function createLoginToken(
  store: TokenStore,
  who: AdminIdentity,
  now: number,
  adminIds: readonly number[],
): Promise<{ token: string; expiresAt: number }> {
  if (!isAdminUser(who.telegramUserId, adminIds)) throw new NotAnAdminError(`${who.telegramUserId} is not an admin`);
  const token = newToken();
  const expiresAt = now + LOGIN_TOKEN_TTL_MS;
  await store.insert({ ...who, tokenHash: hashToken(token), expiresAt, usedAt: null });
  return { token, expiresAt };
}

export type ConsumeResult =
  | { ok: true; admin: AdminIdentity }
  | { ok: false; reason: "invalid" | "expired" | "used" | "not-admin" };

/**
 * Check a token from a login link and use it up. The session it opens is
 * always for the admin the token was made for. Checks the admin list again:
 * someone removed from ADMIN_CHAT_IDS after asking for a link cannot use it.
 */
export async function consumeLoginToken(
  store: TokenStore,
  token: string,
  now: number,
  adminIds: readonly number[],
): Promise<ConsumeResult> {
  // Our tokens are 43 characters of base64url; reject anything else without a lookup.
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { ok: false, reason: "invalid" };
  const tokenHash = hashToken(token);
  const row = await store.findByHash(tokenHash);
  if (!row) return { ok: false, reason: "invalid" };
  if (row.usedAt !== null) return { ok: false, reason: "used" };
  if (row.expiresAt <= now) return { ok: false, reason: "expired" };
  if (!isAdminUser(row.telegramUserId, adminIds)) return { ok: false, reason: "not-admin" };
  if (!(await store.markUsed(tokenHash, now))) return { ok: false, reason: "used" };
  return { ok: true, admin: { telegramUserId: row.telegramUserId, firstName: row.firstName, username: row.username } };
}

export function prismaTokenStore(db: PrismaClient): TokenStore {
  return {
    async insert(t) {
      await db.adminLoginToken.create({
        data: {
          tokenHash: t.tokenHash,
          telegramUserId: BigInt(t.telegramUserId),
          firstName: t.firstName,
          username: t.username,
          expiresAt: new Date(t.expiresAt),
        },
      });
      // Housekeeping: links expired for a day are useless; keep the table small.
      await db.adminLoginToken.deleteMany({ where: { expiresAt: { lt: new Date(t.expiresAt - 24 * 3_600_000) } } });
    },
    async findByHash(tokenHash) {
      const r = await db.adminLoginToken.findUnique({ where: { tokenHash } });
      return r
        ? {
            tokenHash: r.tokenHash,
            telegramUserId: Number(r.telegramUserId),
            firstName: r.firstName,
            username: r.username,
            expiresAt: r.expiresAt.getTime(),
            usedAt: r.usedAt?.getTime() ?? null,
          }
        : null;
    },
    async markUsed(tokenHash, now) {
      const { count } = await db.adminLoginToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: new Date(now) } },
        data: { usedAt: new Date(now) },
      });
      return count === 1;
    },
  };
}
