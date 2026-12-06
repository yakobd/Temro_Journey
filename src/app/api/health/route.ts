import { connection } from "next/server";
import { botStatus, type BotStatus } from "@/lib/bot-health";
import { getPrisma } from "@/lib/db";

/** Give up on the database after this long, so a monitor gets an answer quickly. */
const DB_CHECK_TIMEOUT_MS = 3000;

/** The database's answer, or null when it is down or too slow. */
async function lastHeartbeat(): Promise<{ at: number | null } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), DB_CHECK_TIMEOUT_MS);
  });
  try {
    const row = await Promise.race([getPrisma().botHeartbeat.findUnique({ where: { id: 1 } }), timeout]);
    return { at: row?.at.getTime() ?? null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Health check for monitors and the deployment runbook:
 * 200 { ok: true, db: "up", bot: "up", time } when both are fine, otherwise 503 with the part
 * that is down. The bot is down when its last heartbeat (written every minute) is older than
 * three minutes, or when the database cannot say. Never cached: connection() keeps it out of
 * prerendering, and no-store keeps it out of the browser, Nginx and Cloudflare caches.
 */
export async function GET() {
  await connection();
  const beat = await lastHeartbeat();
  const now = Date.now();
  const db = beat ? "up" : "down";
  const bot: BotStatus = beat ? botStatus(beat.at, now) : "down";
  const ok = db === "up" && bot === "up";
  return Response.json(
    { ok, db, bot, time: new Date(now).toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
