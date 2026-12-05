import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isAdminUser, adminIdsFromEnv } from "../admin-ids";
import { SESSION_TTL_MS, SessionSecretError, adminDisplayName, signSession, verifySession } from "./session";

const SECRET = "x".repeat(32) + "-test-secret";
const NOW = Date.UTC(2026, 11, 5, 9, 0);
const SESSION = { uid: 382624789, name: "Jacob @yakobd", exp: NOW + SESSION_TTL_MS };

describe("session signing", () => {
  it("round-trips a session, Amharic names included", () => {
    expect(verifySession(signSession(SESSION, SECRET), SECRET, NOW)).toEqual(SESSION);
    const am = { ...SESSION, name: "ያዕቆብ" };
    expect(verifySession(signSession(am, SECRET), SECRET, NOW)).toEqual(am);
  });

  it("lasts seven days", () => {
    expect(SESSION_TTL_MS).toBe(7 * 24 * 3_600_000);
    const value = signSession(SESSION, SECRET);
    expect(verifySession(value, SECRET, SESSION.exp - 1)).not.toBeNull();
    expect(verifySession(value, SECRET, SESSION.exp)).toBeNull();
  });

  it("rejects a cookie signed with another secret", () => {
    expect(verifySession(signSession(SESSION, SECRET), "y".repeat(40), NOW)).toBeNull();
  });

  it("rejects a changed payload (someone making themselves another user)", () => {
    const [, sig] = signSession(SESSION, SECRET).split(".");
    const forged = Buffer.from(JSON.stringify({ ...SESSION, uid: 555 })).toString("base64url");
    expect(verifySession(`${forged}.${sig}`, SECRET, NOW)).toBeNull();
    const longer = Buffer.from(JSON.stringify({ ...SESSION, exp: SESSION.exp * 2 })).toString("base64url");
    expect(verifySession(`${longer}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it("rejects junk", () => {
    for (const v of [undefined, "", ".", "abc", "a.b.c", "a.", ".b", "%%%.%%%"]) expect(verifySession(v, SECRET, NOW)).toBeNull();
  });

  it("rejects a well-signed payload of the wrong shape", () => {
    const payload = Buffer.from(JSON.stringify({ uid: "382624789", name: 1, exp: "soon" })).toString("base64url");
    const sig = createHmac("sha256", SECRET).update(payload).digest("base64url");
    expect(verifySession(`${payload}.${sig}`, SECRET, NOW)).toBeNull();
  });

  it("needs a secret of at least 32 characters", () => {
    expect(() => signSession(SESSION, undefined)).toThrow(SessionSecretError);
    expect(() => signSession(SESSION, "short")).toThrow(SessionSecretError);
    expect(() => verifySession("a.b", "", NOW)).toThrow(SessionSecretError);
  });

  it("shows the name with the username when there is one", () => {
    expect(adminDisplayName("Jacob", "yakobd")).toBe("Jacob @yakobd");
    expect(adminDisplayName("አበበ", null)).toBe("አበበ");
  });
});

describe("admin ids", () => {
  it("a valid session is not enough: the user must still be in ADMIN_CHAT_IDS", () => {
    const session = verifySession(signSession(SESSION, SECRET), SECRET, NOW)!;
    expect(isAdminUser(session.uid, adminIdsFromEnv({ ADMIN_CHAT_IDS: "382624789,555" }))).toBe(true);
    expect(isAdminUser(session.uid, adminIdsFromEnv({ ADMIN_CHAT_IDS: "555" }))).toBe(false);
    expect(isAdminUser(session.uid, adminIdsFromEnv({}))).toBe(false);
  });

  it("group ids in ADMIN_CHAT_IDS (for summaries) are never users", () => {
    expect(isAdminUser(-1001234567890, [-1001234567890])).toBe(false);
    expect(isAdminUser(BigInt(382624789), [382624789])).toBe(true);
  });
});
