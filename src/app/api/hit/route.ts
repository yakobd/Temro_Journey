import { connection } from "next/server";
import { getPrisma } from "@/lib/db";
import { DailyVisitors, addisDayKey, clientIp, dayColumn, isBotAgent, parseBeacon } from "@/lib/visits";

/**
 * Page-view beacon from the public pages (src/components/VisitBeacon.tsx). Counts the view per
 * day and page, the day's approximate unique visitors and the views from inside Telegram; stores
 * nothing about the visitor (src/lib/visits.ts). Always answers 204, so it reveals nothing.
 *
 * The salt and the day's hashes live in this process's memory: the web app runs as one process
 * (deploy/ecosystem.config.cjs), so each visitor is seen by the same counter all day.
 */

const visitors = new DailyVisitors();

/** Published program slugs, refreshed every five minutes, so a made-up page is never counted. */
const SLUGS_TTL_MS = 5 * 60_000;
let slugs: { at: number; set: Set<string> } | null = null;

async function publishedSlugs(now: number): Promise<Set<string>> {
  if (slugs && now - slugs.at < SLUGS_TTL_MS) return slugs.set;
  const rows = await getPrisma().event.findMany({ where: { published: true }, select: { slug: true } });
  slugs = { at: now, set: new Set(rows.map((r) => r.slug)) };
  return slugs.set;
}

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  await connection();
  const ua = request.headers.get("user-agent") ?? "";
  // Bots and link previews; prefetches and prerenders are not visits.
  if (isBotAgent(ua)) return done();
  const purpose = `${request.headers.get("sec-purpose") ?? ""} ${request.headers.get("purpose") ?? ""}`;
  if (/prefetch|prerender/i.test(purpose)) return done();

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 500) return done();
  const beacon = parseBeacon(await request.text().catch(() => ""));
  if (!beacon) return done();

  const now = Date.now();
  try {
    if (beacon.slug && !(await publishedSlugs(now)).has(beacon.slug)) return done();
    const visit = visitors.record(clientIp(request.headers), ua, now);
    if (!visit.counts) return done();

    const day = dayColumn(addisDayKey(now));
    const db = getPrisma();
    const uniques = visit.firstToday ? 1 : 0;
    const telegramViews = beacon.telegram ? 1 : 0;
    await db.$transaction([
      db.dailyPageView.upsert({
        where: { day_path: { day, path: beacon.path } },
        create: { day, path: beacon.path, views: 1 },
        update: { views: { increment: 1 } },
      }),
      db.dailyVisit.upsert({
        where: { day },
        create: { day, views: 1, uniques, telegramViews },
        update: { views: { increment: 1 }, uniques: { increment: uniques }, telegramViews: { increment: telegramViews } },
      }),
    ]);
  } catch (err) {
    // A lost count is not worth an error page; note it for the logs.
    console.warn("[hit] could not count a visit:", err instanceof Error ? err.message.split("\n").pop() : err);
  }
  return done();
}
