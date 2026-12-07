import { describe, expect, it } from "vitest";
import { addisInstant } from "./ethiopian-date";
import { addisDayKey, clientIp, countablePath, DailyVisitors, dayColumn, isBotAgent, MAX_VIEWS_PER_VISITOR, parseBeacon, visitorHash } from "./visits";

const PHONE = "Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1";

describe("isBotAgent", () => {
  it.each([
    "Googlebot/2.1 (+http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "TelegramBot (like TwitterBot)",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "WhatsApp/2.23.20.0 A",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0 Safari/537.36",
    "curl/8.4.0",
    "python-requests/2.31.0",
    "Mozilla/5.0 (compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)",
    "",
    "short",
  ])("not counted: %s", (ua) => {
    expect(isBotAgent(ua)).toBe(true);
  });

  it.each([PHONE, IPHONE])("counted: a phone browser", (ua) => {
    expect(isBotAgent(ua)).toBe(false);
  });

  it("null or missing is a bot", () => {
    expect(isBotAgent(null)).toBe(true);
    expect(isBotAgent(undefined)).toBe(true);
  });
});

describe("countablePath", () => {
  it("counts the map and program pages only", () => {
    expect(countablePath("/")).toEqual({ path: "/", slug: null });
    expect(countablePath("/events/yaredawi-zema")).toEqual({ path: "/events/yaredawi-zema", slug: "yaredawi-zema" });
    expect(countablePath("/events/yaredawi-zema/")).toEqual({ path: "/events/yaredawi-zema", slug: "yaredawi-zema" });
  });

  it.each(["/admin", "/admin/stats", "/events", "/events/", "/events/A-B", "/events/x/y", "/events/../admin", "/api/hit", "", "x", 5, null, `/events/${"a".repeat(90)}`])(
    "ignores %s",
    (p) => {
      expect(countablePath(p)).toBeNull();
    },
  );
});

describe("parseBeacon", () => {
  it("reads the path and whether it came from inside Telegram", () => {
    expect(parseBeacon('{"p":"/","tg":true}')).toEqual({ path: "/", slug: null, telegram: true });
    expect(parseBeacon('{"p":"/events/timket"}')).toEqual({ path: "/events/timket", slug: "timket", telegram: false });
    expect(parseBeacon('{"p":"/","tg":"yes"}')).toEqual({ path: "/", slug: null, telegram: false });
  });

  it("ignores anything else", () => {
    expect(parseBeacon("")).toBeNull();
    expect(parseBeacon("not json")).toBeNull();
    expect(parseBeacon("null")).toBeNull();
    expect(parseBeacon('"/"')).toBeNull();
    expect(parseBeacon('{"p":"/admin"}')).toBeNull();
    expect(parseBeacon(JSON.stringify({ p: "/", pad: "x".repeat(600) }))).toBeNull();
  });
});

describe("clientIp", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  it("prefers Cloudflare's header, then Nginx's, then the first forwarded address", () => {
    expect(clientIp(h({ "cf-connecting-ip": "1.1.1.1", "x-real-ip": "2.2.2.2", "x-forwarded-for": "3.3.3.3" }))).toBe("1.1.1.1");
    expect(clientIp(h({ "x-real-ip": "2.2.2.2", "x-forwarded-for": "3.3.3.3" }))).toBe("2.2.2.2");
    expect(clientIp(h({ "x-forwarded-for": "3.3.3.3, 10.0.0.1" }))).toBe("3.3.3.3");
    expect(clientIp(h({}))).toBe("");
  });
});

describe("days", () => {
  it("uses the Addis date (UTC+3)", () => {
    expect(addisDayKey(Date.UTC(2026, 11, 6, 20, 59))).toBe("2026-12-06");
    expect(addisDayKey(Date.UTC(2026, 11, 6, 21, 0))).toBe("2026-12-07");
    expect(dayColumn("2026-12-07").toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });
});

describe("DailyVisitors", () => {
  const morning = addisInstant({ year: 2026, month: 12, day: 7 }, 8, 0);
  const evening = addisInstant({ year: 2026, month: 12, day: 7 }, 20, 0);
  const tomorrow = addisInstant({ year: 2026, month: 12, day: 8 }, 8, 0);

  it("counts each visitor once a day, and again the next day", () => {
    const v = new DailyVisitors();
    expect(v.record("1.1.1.1", PHONE, morning)).toEqual({ firstToday: true, counts: true });
    expect(v.record("1.1.1.1", PHONE, evening)).toEqual({ firstToday: false, counts: true });
    expect(v.record("1.1.1.1", IPHONE, evening).firstToday).toBe(true); // another device
    expect(v.record("2.2.2.2", PHONE, evening).firstToday).toBe(true);
    expect(v.size).toBe(3);
    expect(v.record("1.1.1.1", PHONE, tomorrow)).toEqual({ firstToday: true, counts: true });
    expect(v.size).toBe(1);
  });

  it("uses a new random salt each day, so hashes cannot be linked across days", () => {
    const salts: Buffer[] = [];
    const v = new DailyVisitors((n) => {
      const b = Buffer.alloc(n, salts.length + 1);
      salts.push(b);
      return b;
    });
    v.record("1.1.1.1", PHONE, morning);
    v.record("1.1.1.1", PHONE, evening);
    v.record("1.1.1.1", PHONE, tomorrow);
    expect(salts).toHaveLength(2);
    expect(visitorHash("1.1.1.1", PHONE, salts[0])).not.toBe(visitorHash("1.1.1.1", PHONE, salts[1]));
  });

  it("stops counting a visitor's views past the daily cap", () => {
    const v = new DailyVisitors();
    for (let i = 0; i < MAX_VIEWS_PER_VISITOR; i++) expect(v.record("9.9.9.9", PHONE, morning).counts).toBe(true);
    expect(v.record("9.9.9.9", PHONE, morning)).toEqual({ firstToday: false, counts: false });
  });

  it("the hash holds neither the address nor the browser", () => {
    const hash = visitorHash("196.188.1.1", PHONE, Buffer.alloc(32, 7));
    expect(hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).not.toContain("196");
  });
});
