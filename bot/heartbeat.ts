/**
 * The bot's heartbeat: one database row (BotHeartbeat, id 1) rewritten every minute, and once at
 * startup. /api/health reports the bot down when it is older than three minutes
 * (src/lib/bot-health.ts), so an uptime monitor notices a bot that stopped or hangs.
 */

import type { PrismaClient } from "../src/generated/prisma/client";
import { HEARTBEAT_INTERVAL_MS } from "../src/lib/bot-health";
import { log } from "./log";

export async function writeHeartbeat(db: Pick<PrismaClient, "botHeartbeat">, now: Date, startedAt: Date): Promise<void> {
  await db.botHeartbeat.upsert({
    where: { id: 1 },
    create: { id: 1, at: now, startedAt },
    update: { at: now, startedAt },
  });
}

export function startHeartbeat(db: Pick<PrismaClient, "botHeartbeat">): { stop: () => void } {
  const startedAt = new Date();
  let failing = false;
  const beat = async () => {
    try {
      await writeHeartbeat(db, new Date(), startedAt);
      if (failing) log.info("Heartbeat written again.");
      failing = false;
    } catch (err) {
      // Logged once per outage, not every minute.
      if (!failing) log.warn("Could not write the heartbeat (the health check will report the bot down):", String(err));
      failing = true;
    }
  };
  void beat();
  const timer = setInterval(() => void beat(), HEARTBEAT_INTERVAL_MS);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
