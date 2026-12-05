import { describe, expect, it } from "vitest";
import {
  LOGIN_TOKEN_TTL_MS,
  NotAnAdminError,
  consumeLoginToken,
  createLoginToken,
  hashToken,
  type StoredToken,
  type TokenStore,
} from "./login-token";

const ADMIN = { telegramUserId: 382624789, firstName: "Jacob", username: "yakobd" };
const OTHER_ADMIN = { telegramUserId: 555, firstName: "Abebe", username: null };
const ADMINS = [382624789, 555, -1001234567890];
const NOW = Date.UTC(2026, 11, 5, 9, 0);

/** In-memory TokenStore with the same rules as the Prisma one. */
function memoryStore() {
  const rows = new Map<string, StoredToken>();
  const store: TokenStore = {
    async insert(t) {
      rows.set(t.tokenHash, { ...t });
    },
    async findByHash(h) {
      const r = rows.get(h);
      return r ? { ...r } : null;
    },
    async markUsed(h, now) {
      const r = rows.get(h);
      if (!r || r.usedAt !== null || r.expiresAt <= now) return false;
      r.usedAt = now;
      return true;
    },
  };
  return { store, rows };
}

describe("createLoginToken", () => {
  it("stores only a hash, valid for ten minutes", async () => {
    const { store, rows } = memoryStore();
    const { token, expiresAt } = await createLoginToken(store, ADMIN, NOW, ADMINS);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt).toBe(NOW + LOGIN_TOKEN_TTL_MS);
    expect(LOGIN_TOKEN_TTL_MS).toBe(10 * 60_000);
    const [row] = [...rows.values()];
    expect(row.tokenHash).toBe(hashToken(token));
    expect(row.tokenHash).not.toContain(token);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("makes a different token every time", async () => {
    const { store } = memoryStore();
    const a = await createLoginToken(store, ADMIN, NOW, ADMINS);
    const b = await createLoginToken(store, ADMIN, NOW, ADMINS);
    expect(a.token).not.toBe(b.token);
  });

  it("refuses users who are not admins, and group ids", async () => {
    const { store, rows } = memoryStore();
    await expect(createLoginToken(store, { ...ADMIN, telegramUserId: 42 }, NOW, ADMINS)).rejects.toThrow(NotAnAdminError);
    await expect(createLoginToken(store, { ...ADMIN, telegramUserId: -1001234567890 }, NOW, ADMINS)).rejects.toThrow(
      NotAnAdminError,
    );
    expect(rows.size).toBe(0);
  });
});

describe("consumeLoginToken", () => {
  it("logs in the admin the token was made for", async () => {
    const { store } = memoryStore();
    const { token } = await createLoginToken(store, ADMIN, NOW, ADMINS);
    expect(await consumeLoginToken(store, token, NOW + 60_000, ADMINS)).toEqual({ ok: true, admin: ADMIN });
  });

  it("works once only", async () => {
    const { store } = memoryStore();
    const { token } = await createLoginToken(store, ADMIN, NOW, ADMINS);
    expect((await consumeLoginToken(store, token, NOW + 1000, ADMINS)).ok).toBe(true);
    expect(await consumeLoginToken(store, token, NOW + 2000, ADMINS)).toEqual({ ok: false, reason: "used" });
  });

  it("two tabs at once: only one wins", async () => {
    const { store } = memoryStore();
    const { token } = await createLoginToken(store, ADMIN, NOW, ADMINS);
    const results = await Promise.all([1, 2, 3].map(() => consumeLoginToken(store, token, NOW + 1000, ADMINS)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("expires after ten minutes", async () => {
    const { store } = memoryStore();
    const { token, expiresAt } = await createLoginToken(store, ADMIN, NOW, ADMINS);
    expect((await consumeLoginToken(store, token, expiresAt - 1, ADMINS)).ok).toBe(true);
    const { token: late } = await createLoginToken(store, ADMIN, NOW, ADMINS);
    expect(await consumeLoginToken(store, late, expiresAt, ADMINS)).toEqual({ ok: false, reason: "expired" });
    expect(await consumeLoginToken(store, late, expiresAt + 3_600_000, ADMINS)).toEqual({ ok: false, reason: "expired" });
  });

  it("refuses a user removed from ADMIN_CHAT_IDS after asking for the link", async () => {
    const { store } = memoryStore();
    const { token } = await createLoginToken(store, OTHER_ADMIN, NOW, ADMINS);
    const without = ADMINS.filter((id) => id !== OTHER_ADMIN.telegramUserId);
    expect(await consumeLoginToken(store, token, NOW + 1000, without)).toEqual({ ok: false, reason: "not-admin" });
  });

  it("a token always signs in its own user, never another admin", async () => {
    const { store } = memoryStore();
    const mine = await createLoginToken(store, ADMIN, NOW, ADMINS);
    const theirs = await createLoginToken(store, OTHER_ADMIN, NOW, ADMINS);
    const a = await consumeLoginToken(store, mine.token, NOW + 1, ADMINS);
    const b = await consumeLoginToken(store, theirs.token, NOW + 1, ADMINS);
    expect(a.ok && a.admin.telegramUserId).toBe(ADMIN.telegramUserId);
    expect(b.ok && b.admin.telegramUserId).toBe(OTHER_ADMIN.telegramUserId);
  });

  it("rejects unknown, malformed and tampered tokens", async () => {
    const { store } = memoryStore();
    const { token } = await createLoginToken(store, ADMIN, NOW, ADMINS);
    const flipped = (token[0] === "A" ? "B" : "A") + token.slice(1);
    expect(await consumeLoginToken(store, flipped, NOW, ADMINS)).toEqual({ ok: false, reason: "invalid" });
    expect(await consumeLoginToken(store, "", NOW, ADMINS)).toEqual({ ok: false, reason: "invalid" });
    expect(await consumeLoginToken(store, "short", NOW, ADMINS)).toEqual({ ok: false, reason: "invalid" });
    expect(await consumeLoginToken(store, hashToken(token), NOW, ADMINS)).toEqual({ ok: false, reason: "invalid" });
  });
});
