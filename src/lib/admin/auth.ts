/**
 * Who is signed in to the admin pages. Every admin page, server action and
 * admin API route calls getAdmin() or requireAdmin(): a valid signed session
 * cookie is not enough on its own, the user must also still be listed in
 * ADMIN_CHAT_IDS (so removing someone there locks them out at once, after a
 * restart of the web app).
 */

import "server-only";

import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminIdsFromEnv, isAdminUser } from "../admin-ids";
import { SESSION_COOKIE, SESSION_TTL_MS, SessionSecretError, signSession, verifySession, type AdminSession } from "./session";

export type { AdminSession };

/** Whether ADMIN_SESSION_SECRET is usable (the sign-in page says so when it is not). */
export function adminConfigured(): boolean {
  const secret = process.env.ADMIN_SESSION_SECRET;
  return typeof secret === "string" && secret.length >= 32;
}

export async function getAdmin(): Promise<AdminSession | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return null;
  // The clock is read per request, never captured in a prerender.
  await io();
  try {
    const session = verifySession(value, process.env.ADMIN_SESSION_SECRET, Date.now());
    return session && isAdminUser(session.uid, adminIdsFromEnv()) ? session : null;
  } catch (err) {
    if (err instanceof SessionSecretError) {
      console.error(`[admin] ${err.message}`);
      return null;
    }
    throw err;
  }
}

/** For admin pages: the admin, or a redirect to the sign-in page. */
export async function requireAdmin(): Promise<AdminSession> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/signin");
  return admin;
}

/** Start a session (in a server action, after a login token was accepted). */
export async function startSession(uid: number, name: string): Promise<void> {
  const exp = Date.now() + SESSION_TTL_MS;
  (await cookies()).set(SESSION_COOKIE, signSession({ uid, name, exp }, process.env.ADMIN_SESSION_SECRET), {
    httpOnly: true,
    // Browsers treat http://localhost as secure too, but not a phone on the LAN in development.
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
