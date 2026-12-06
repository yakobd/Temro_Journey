import { describe, expect, it } from "vitest";
import {
  BROADCAST_ERRORS,
  BROADCAST_HEADER,
  BROADCAST_MAX_CHARS,
  QUIET_HOURS_TEXT,
  audienceColumns,
  audienceFromColumns,
  audienceLabel,
  audienceWhere,
  broadcastButton,
  broadcastHtml,
  countDeliveries,
  inAudience,
  inQuietHours,
  quietHoursEnd,
  repeatWarning,
  textLength,
  validateBroadcastText,
  type Audience,
} from "./broadcast";
import { addisInstant } from "./ethiopian-date";

const DAY = 86_400_000;
const addis = (day: number, hour: number, minute = 0) => addisInstant({ year: 2026, month: 12, day }, hour, minute);

describe("message text", () => {
  it("trims, keeps line breaks, normalises Windows line ends", () => {
    expect(validateBroadcastText("  ሰላም\r\nለኹላችኹም  ")).toEqual({ ok: true, text: "ሰላም\nለኹላችኹም" });
  });

  it("refuses empty and too long, counting characters as people do", () => {
    expect(validateBroadcastText("   ")).toEqual({ ok: false, error: BROADCAST_ERRORS.empty });
    expect(validateBroadcastText(null)).toEqual({ ok: false, error: BROADCAST_ERRORS.empty });
    expect(validateBroadcastText("ሀ".repeat(BROADCAST_MAX_CHARS)).ok).toBe(true);
    expect(validateBroadcastText("ሀ".repeat(BROADCAST_MAX_CHARS + 1))).toEqual({ ok: false, error: BROADCAST_ERRORS.tooLong });
    expect(textLength("📢ሀ")).toBe(2);
    expect(validateBroadcastText("📢".repeat(BROADCAST_MAX_CHARS)).ok).toBe(true);
  });

  it("starts with the fixed header in bold and escapes everything the admin wrote", () => {
    const html = broadcastHtml('<b>ሰላም</b> & <a href="x">');
    expect(html).toBe(`<b>${BROADCAST_HEADER}</b>\n\n&lt;b&gt;ሰላም&lt;/b&gt; &amp; &lt;a href="x"&gt;`);
    expect(BROADCAST_HEADER).toBe("📢 የተምሮ ማስተማር 80ኛ ዓመት በዓል ኮሚቴ");
  });
});

describe("button", () => {
  const site = "https://80th.temro.org";
  it("opens the program page or the map, only on an https site", () => {
    expect(broadcastButton({ kind: "event", slug: "yaredawi-zema" }, site)).toEqual({
      text: "ዝርዝር ይመልከቱ",
      url: "https://80th.temro.org/events/yaredawi-zema",
    });
    expect(broadcastButton({ kind: "map" }, site)).toEqual({ text: "ካርታውን ክፈት", webAppUrl: site });
    expect(broadcastButton({ kind: "none" }, site)).toBeNull();
    expect(broadcastButton({ kind: "map" }, "http://localhost:3000")).toBeNull();
    expect(broadcastButton({ kind: "event", slug: "Bad Slug" }, site)).toBeNull();
  });
});

describe("audiences", () => {
  const member = (over: Partial<{ id: number; active: boolean; subscribedAll: boolean }> = {}) => ({ id: 1, active: true, subscribedAll: false, ...over });
  const none = new Set<number>();

  it("everyone active; never the stopped", () => {
    expect(inAudience(member(), none, { kind: "all" })).toBe(true);
    expect(inAudience(member({ active: false }), none, { kind: "all" })).toBe(false);
  });

  it("a program's subscribers include the all-programs subscribers", () => {
    const a: Audience = { kind: "event", eventId: 5 };
    expect(inAudience(member(), new Set([5]), a)).toBe(true);
    expect(inAudience(member({ subscribedAll: true }), none, a)).toBe(true);
    expect(inAudience(member(), new Set([6]), a)).toBe(false);
    expect(inAudience(member({ active: false, subscribedAll: true }), new Set([5]), a)).toBe(false);
  });

  it("one person, only while active", () => {
    expect(inAudience(member({ id: 9 }), none, { kind: "person", subscriberId: 9 })).toBe(true);
    expect(inAudience(member({ id: 8 }), none, { kind: "person", subscriberId: 9 })).toBe(false);
    expect(inAudience(member({ id: 9, active: false }), none, { kind: "person", subscriberId: 9 })).toBe(false);
  });

  it("the database filter says the same", () => {
    expect(audienceWhere({ kind: "all" })).toEqual({ active: true });
    expect(audienceWhere({ kind: "event", eventId: 5 })).toEqual({
      active: true,
      OR: [{ subscribedAll: true }, { subscriptions: { some: { eventId: 5 } } }],
    });
    expect(audienceWhere({ kind: "person", subscriberId: 9 })).toEqual({ active: true, id: 9 });
  });

  it("round-trips through the stored columns; a forgotten person reads back as null", () => {
    for (const a of [{ kind: "all" }, { kind: "event", eventId: 5 }, { kind: "person", subscriberId: 9 }] as Audience[]) {
      expect(audienceFromColumns(audienceColumns(a))).toEqual(a);
    }
    expect(audienceFromColumns({ audience: "person", audienceEventId: null, audienceSubscriberId: null })).toBeNull();
  });

  it("labels", () => {
    expect(audienceLabel({ kind: "all" })).toBe("ለሁሉም ተመዝጋቢዎች");
    expect(audienceLabel({ kind: "event", eventId: 5 }, { eventShortTitle: "ያሬዳዊ ዜማ" })).toBe("ለያሬዳዊ ዜማ ተመዝጋቢዎች");
    expect(audienceLabel({ kind: "person", subscriberId: 9 }, { personName: "አበበ" })).toBe("ለአበበ");
    expect(audienceLabel({ kind: "person", subscriberId: 9 })).toBe("ለአንድ ሰው");
    expect(audienceLabel(null)).toBe("ለአንድ ሰው (መረጃውን አጥፍቷል)");
  });
});

describe("third message to the same audience within a week", () => {
  const now = addis(10, 12);
  const ev5: Audience = { kind: "event", eventId: 5 };
  it("warns at the third, not before", () => {
    expect(repeatWarning([{ audience: ev5, createdAt: now - DAY }], ev5, now)).toBe(false);
    expect(repeatWarning([{ audience: ev5, createdAt: now - DAY }, { audience: ev5, createdAt: now - 2 * DAY }], ev5, now)).toBe(true);
  });

  it("counts only the same audience, within seven days", () => {
    const recent = [
      { audience: ev5, createdAt: now - DAY },
      { audience: { kind: "event", eventId: 6 } as Audience, createdAt: now - DAY },
      { audience: ev5, createdAt: now - 8 * DAY },
      { audience: null, createdAt: now - DAY },
    ];
    expect(repeatWarning(recent, ev5, now)).toBe(false);
    expect(repeatWarning([{ audience: { kind: "all" }, createdAt: now - DAY }, { audience: { kind: "all" }, createdAt: now }], { kind: "all" }, now)).toBe(true);
  });
});

describe("quiet hours (21:00 to 07:00 Addis)", () => {
  it("knows the edges", () => {
    expect(inQuietHours(addis(10, 20, 59))).toBe(false);
    expect(inQuietHours(addis(10, 21, 0))).toBe(true);
    expect(inQuietHours(addis(11, 3, 0))).toBe(true);
    expect(inQuietHours(addis(11, 6, 59))).toBe(true);
    expect(inQuietHours(addis(11, 7, 0))).toBe(false);
  });

  it("a message queued in the evening waits until 07:00 the next morning", () => {
    expect(quietHoursEnd(addis(10, 22, 15))).toBe(addis(11, 7, 0));
    expect(quietHoursEnd(addis(11, 2, 0))).toBe(addis(11, 7, 0));
    expect(quietHoursEnd(addis(11, 9, 0))).toBe(addis(11, 9, 0));
    // Across a month end.
    expect(quietHoursEnd(addisInstant({ year: 2026, month: 12, day: 31 }, 23, 0))).toBe(addisInstant({ year: 2027, month: 1, day: 1 }, 7, 0));
  });

  it("is said in Ethiopian time", () => {
    expect(QUIET_HOURS_TEXT).toBe("ከምሽቱ 3:00 እስከ ከጠዋቱ 1:00");
  });
});

describe("results", () => {
  it("counts delivered, failed, blocked and waiting", () => {
    expect(
      countDeliveries([
        { status: "sent", count: 5 },
        { status: "failed", count: 1 },
        { status: "blocked", count: 2 },
        { status: "pending", count: 3 },
        { status: "sending", count: 1 },
      ]),
    ).toEqual({ sent: 5, failed: 1, blocked: 2, waiting: 4 });
  });
});
