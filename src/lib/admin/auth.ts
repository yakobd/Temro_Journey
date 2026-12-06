/**
 * Who is signed in to the admin pages, and what they may do. Every admin page, server action
 * and admin API route calls requirePage(), adminFor() or getAdmin(): a valid signed session
 * cookie is not enough on its own. On every request the user must still be an owner
 * (ADMIN_CHAT_IDS) or have an AdminUser row, and have the permission that page or action needs
 * (src/lib/admin/permissions.ts). Removing an admin on the dashboard locks them out at once;
 * removing an owner from ADMIN_CHAT_IDS does after a restart of the web app.
 */

import "server-only";

import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminIdsFromEnv } from "../admin-ids";
import { getPrisma } from "../db";
import { ACTION_PERMISSIONS, PAGE_PERMISSIONS, can, type AdminAction, type AdminPage, type AdminRole } from "./permissions";
import { roleOf } from "./roles-db";
import { SESSION_COOKIE, SESSION_TTL_MS, SessionSecretError, signSession, verifySession, type AdminSession } from "./session";

export type { AdminSession };

/** The signed-in admin and their role, as checked on this request. */
export interface AdminContext extends AdminSession {
  role: AdminRole;
}

/** Whether ADMIN_SESSION_SECRET is usable (the sign-in page says so when it is not). */
export function adminConfigured(): boolean {
  const secret = process.env.ADMIN_SESSION_SECRET;
  return typeof secret === "string" && secret.length >= 32;
}

export async function getAdmin(): Promise<AdminContext | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return null;
  // The clock is read per request, never captured in a prerender.
  await io();
  let session: AdminSession | null;
  try {
    session = verifySession(value, process.env.ADMIN_SESSION_SECRET, Date.now());
  } catch (err) {
    if (err instanceof SessionSecretError) {
      console.error(`[admin] ${err.message}`);
      return null;
    }
    throw err;
  }
  if (!session) return null;
  const role = await roleOf(getPrisma(), session.uid, adminIdsFromEnv());
  return role ? { ...session, role } : null;
}

/**
 * For admin pages: the admin, or a redirect to the sign-in page. Without the page's permission,
 * back to the program list (which every admin may see) with a note.
 */
export async function requirePage(page: AdminPage): Promise<AdminContext> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/signin");
  if (!can(admin.role, PAGE_PERMISSIONS[page])) redirect("/admin?denied=1");
  return admin;
}

/** For server actions and admin API routes: the admin, or why not. */
export async function adminFor(action: AdminAction): Promise<AdminContext | "signed-out" | "denied"> {
  const admin = await getAdmin();
  if (!admin) return "signed-out";
  return can(admin.role, ACTION_PERMISSIONS[action]) ? admin : "denied";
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
