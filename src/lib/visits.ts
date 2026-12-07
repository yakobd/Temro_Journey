/**
 * Visitor counts, with no cookies and no personal data. The public pages send one small beacon
 * on load (src/components/VisitBeacon.tsx) to /api/hit, which counts:
 *
 * - page views per day (Addis date) per page: "/" or "/events/<slug>";
 * - approximate daily unique visitors: a SHA-256 of IP + user agent + a salt. The salt is random,
 *   lives only in this process's memory and is replaced every day, so yesterday's hashes cannot
 *   be recomputed or linked to today's. The hashes themselves are kept in memory for the day and
 *   never stored; only the day's count reaches the database. (A restart of the web app forgets
 *   the day's hashes, so a visitor may be counted twice that day: hence "approximate".)
 * - views from inside Telegram (the Mini App or Telegram's own browser) versus other browsers.
 *
 * Bots and link previews (by user agent), prefetches, the admin pages and any other address are
 * not counted. Pure helpers plus the in-memory day state; the route does the database writes.
 */

import { createHash, randomBytes } from "node:crypto";
import { toAddis } from "./ethiopian-date";

/** User agents of crawlers, link previews, monitors and scripts: never counted. */
const BOT_AGENT =
  /bot\b|bot\/|crawl|spider|slurp|scrap|preview|headless|lighthouse|pagespeed|facebookexternalhit|facebookcatalog|embedly|whatsapp|skypeuripreview|vkshare|discord|curl|wget|python|httpclient|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|monitor|uptime|pingdom|statuscake/i;

export function isBotAgent(userAgent: string | null | undefined): boolean {
  const ua = (userAgent ?? "").trim();
  return ua.length < 10 || BOT_AGENT.test(ua);
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The page a beacon names, if it is one we count: "/" or "/events/<slug>" (slug as stored). */
export function countablePath(value: unknown): { path: string; slug: string | null } | null {
  if (typeof value !== "string" || value.length > 80) return null;
  const path = value.length > 1 ? value.replace(/\/$/, "") : value;
  if (path === "/") return { path, slug: null };
  const m = /^\/events\/([^/]+)$/.exec(path);
  if (m && SLUG_RE.test(m[1])) return { path, slug: m[1] };
  return null;
}

/** The visitor's address as Nginx and Cloudflare pass it on. */
export function clientIp(headers: Pick<Headers, "get">): string {
  const cf = headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
}

/** "2026-12-06": the Addis date at `now`. */
export function addisDayKey(now: number): string {
  const d = toAddis(now);
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

/** A day key → the value for a DATE column (midnight UTC). */
export function dayColumn(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

export function visitorHash(ip: string, userAgent: string, salt: Buffer): string {
  return createHash("sha256").update(salt).update("\0").update(ip).update("\0").update(userAgent).digest("base64url");
}

/** Views counted per visitor and day; more (a reload loop, a script) are ignored. */
export const MAX_VIEWS_PER_VISITOR = 200;
/** Visitors remembered per day before new ones stop counting as unique (memory bound). */
const MAX_VISITORS_PER_DAY = 200_000;

export interface Visit {
  /** The visitor's first view today: counts towards the day's uniques */
  firstToday: boolean;
  /** False once the visitor is over MAX_VIEWS_PER_VISITOR today: count nothing */
  counts: boolean;
}

/**
 * Today's salt and today's hashes, in memory only. A new day (Addis) gets a new random salt and
 * an empty set; the old salt is gone for good.
 */
export class DailyVisitors {
  private day = "";
  private salt: Buffer = Buffer.alloc(0);
  private views = new Map<string, number>();

  constructor(private readonly random: (n: number) => Buffer = randomBytes) {}

  record(ip: string, userAgent: string, now: number): Visit {
    const day = addisDayKey(now);
    if (day !== this.day) {
      this.day = day;
      this.salt = this.random(32);
      this.views = new Map();
    }
    const key = visitorHash(ip, userAgent, this.salt);
    const seen = this.views.get(key);
    if (seen === undefined) {
      if (this.views.size >= MAX_VISITORS_PER_DAY) return { firstToday: false, counts: true };
      this.views.set(key, 1);
      return { firstToday: true, counts: true };
    }
    if (seen >= MAX_VIEWS_PER_VISITOR) return { firstToday: false, counts: false };
    this.views.set(key, seen + 1);
    return { firstToday: false, counts: true };
  }

  /** For tests: how many visitors today. */
  get size(): number {
    return this.views.size;
  }
}

/** The beacon's body: { p: path, tg: opened inside Telegram }. Anything else is ignored. */
export function parseBeacon(body: string): { path: string; slug: string | null; telegram: boolean } | null {
  if (body.length > 500) return null;
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const page = countablePath((data as { p?: unknown }).p);
  if (!page) return null;
  return { ...page, telegram: (data as { tg?: unknown }).tg === true };
}
