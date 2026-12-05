import { connection } from "next/server";
import { getPrisma } from "@/lib/db";

/** Give up on the database after this long, so a monitor gets an answer quickly. */
const DB_CHECK_TIMEOUT_MS = 3000;

async function databaseUp(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), DB_CHECK_TIMEOUT_MS);
  });
  try {
    await Promise.race([getPrisma().$queryRaw`SELECT 1`, timeout]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Health check for monitors and the deployment runbook:
 * 200 { ok: true, db: "up", time } or 503 { ok: false, db: "down", time }.
 * Never cached: connection() keeps it out of prerendering, and no-store keeps
 * it out of the browser, Nginx and Cloudflare caches.
 */
export async function GET() {
  await connection();
  const db = (await databaseUp()) ? "up" : "down";
  const ok = db === "up";
  return Response.json(
    { ok, db, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
