/**
 * Admin session cookie: a small JSON payload and an HMAC-SHA256 signature
 * made with ADMIN_SESSION_SECRET, "<payload>.<signature>", both base64url.
 * Not encrypted (it holds only the admin's Telegram id and name), but it
 * cannot be changed or forged without the secret. Pure: no cookies or env here.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "temro80_admin";
export const SESSION_TTL_MS = 7 * 24 * 3_600_000;
/** At least 32 characters; `openssl rand -base64 48` gives 64. */
export const MIN_SECRET_LENGTH = 32;

export interface AdminSession {
  /** Telegram user id */
  uid: number;
  /** Shown on the admin pages and written to the audit log */
  name: string;
  /** Expiry, ms since epoch */
  exp: number;
}

export class SessionSecretError extends Error {}

function checkSecret(secret: string | undefined): string {
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new SessionSecretError(
      `ADMIN_SESSION_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters (generate one with: openssl rand -base64 48).`,
    );
  }
  return secret;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signSession(session: AdminSession, secret: string | undefined): string {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${payload}.${sign(payload, checkSecret(secret))}`;
}

/** The session in a cookie value, or null if it is malformed, tampered with or expired. */
export function verifySession(value: string | undefined, secret: string | undefined, now: number): AdminSession | null {
  const key = checkSecret(secret);
  if (!value) return null;
  const dot = value.indexOf(".");
  if (dot <= 0 || dot !== value.lastIndexOf(".")) return null;
  const payload = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1), "base64url");
  const expected = Buffer.from(sign(payload, key), "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const s = data as Partial<AdminSession>;
  if (typeof s.uid !== "number" || typeof s.name !== "string" || typeof s.exp !== "number") return null;
  if (s.exp <= now) return null;
  return { uid: s.uid, name: s.name, exp: s.exp };
}

/** "Abebe @abebe" or "Abebe". */
export function adminDisplayName(firstName: string, username: string | null): string {
  return username ? `${firstName} @${username}` : firstName;
}
