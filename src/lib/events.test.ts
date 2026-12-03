import { describe, expect, it } from "vitest";
import { addisInstant, ethiopianMonthName, toAddis } from "./ethiopian-date";
import rawFile from "../../reference/events.json";
import {
  EVENTS,
  LIVE_WINDOW_MS,
  getNextEvent,
  getStatus,
  journeyProgress,
  loadEvents,
  type JubileeEvent,
} from "./events";

const HOUR = 3_600_000;
const bySlug = (slug: string): JubileeEvent => {
  const e = EVENTS.find((x) => x.slug === slug);
  if (!e) throw new Error(slug);
  return e;
};

describe("loading events.json", () => {
  it("loads 14 events in date order", () => {
    expect(EVENTS).toHaveLength(14);
    for (let i = 1; i < EVENTS.length; i++) expect(EVENTS[i].startsAt).toBeGreaterThan(EVENTS[i - 1].startsAt);
    expect(EVENTS.map((e) => e.order)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
  });

  it("starts each event at its Addis Ababa start time on a Sunday", () => {
    for (const e of EVENTS) {
      const a = toAddis(e.startsAt);
      expect(a.weekday).toBe(0);
      expect(`${a.year}-${String(a.month).padStart(2, "0")}-${String(a.day).padStart(2, "0")}`).toBe(e.date);
      expect(`${String(a.hour).padStart(2, "0")}:${String(a.minute).padStart(2, "0")}`).toBe(e.startTime);
    }
  });

  it("stores 09:30 Addis as 06:30 UTC", () => {
    expect(new Date(bySlug("research-paper-1").startsAt).toISOString()).toBe("2026-12-06T06:30:00.000Z");
  });

  it("keeps the month names in events.json consistent with the calendar", () => {
    for (const raw of rawFile.events) expect(ethiopianMonthName(raw.ec.month)).toBe(raw.ec.monthName);
  });

  it("only has confirmed details for the research paper", () => {
    const confirmed = EVENTS.filter((e) => e.startTimeConfirmed).map((e) => e.slug);
    expect(confirmed).toEqual(["research-paper-1"]);
    const rp = bySlug("research-paper-1");
    expect(rp.speaker?.name).toBe("አባ ኃይለ ገብርኤል");
    expect(rp.venue).not.toBeNull();
  });

  it("marks only the closing ceremony as the finale", () => {
    expect(EVENTS.filter((e) => e.isFinale).map((e) => e.slug)).toEqual(["closing-ceremony"]);
  });

  it("rejects an Ethiopian date that does not match the Gregorian date", () => {
    const bad = structuredClone(rawFile);
    bad.events[0].ec.day = 14;
    expect(() => loadEvents(bad)).toThrow(/does not match/);
  });
});

describe("getStatus", () => {
  const first = EVENTS[0];
  const second = EVENTS[1];
  const third = EVENTS[2];
  const finale = EVENTS[EVENTS.length - 1];

  it("before the journey: first is next, the rest upcoming", () => {
    const now = first.startsAt - 10 * 24 * HOUR;
    expect(getStatus(first, now)).toBe("next");
    expect(EVENTS.slice(1).every((e) => getStatus(e, now) === "upcoming")).toBe(true);
  });

  it("is live from the start until six hours later", () => {
    expect(getStatus(second, second.startsAt - 1)).toBe("next");
    expect(getStatus(second, second.startsAt)).toBe("live");
    expect(getStatus(second, second.startsAt + LIVE_WINDOW_MS)).toBe("live");
    expect(getStatus(second, second.startsAt + LIVE_WINDOW_MS + 1)).toBe("past");
  });

  it("has no next event while one is live", () => {
    const now = second.startsAt + HOUR;
    expect(getStatus(first, now)).toBe("past");
    expect(getStatus(second, now)).toBe("live");
    expect(getStatus(third, now)).toBe("upcoming");
    expect(getNextEvent(now)?.slug).toBe(second.slug);
  });

  it("moves next on once the live window ends", () => {
    const now = second.startsAt + LIVE_WINDOW_MS + 1;
    expect(getStatus(second, now)).toBe("past");
    expect(getStatus(third, now)).toBe("next");
  });

  it("on 2026-12-03 the research paper is next", () => {
    const now = addisInstant({ year: 2026, month: 12, day: 3 }, 12);
    expect(EVENTS.map((e) => getStatus(e, now))).toEqual([
      "past", "next", ...Array<string>(12).fill("upcoming"),
    ]);
  });

  it("after the finale everything is past", () => {
    const now = finale.startsAt + LIVE_WINDOW_MS + 1;
    expect(EVENTS.every((e) => getStatus(e, now) === "past")).toBe(true);
    expect(getNextEvent(now)).toBeUndefined();
  });

  it("works on a custom list", () => {
    const list = [third, finale];
    expect(getStatus(finale, third.startsAt - 1, list)).toBe("upcoming");
    expect(getStatus(finale, third.startsAt + LIVE_WINDOW_MS + 1, list)).toBe("next");
  });
});

describe("journeyProgress", () => {
  it("runs from 0 at the first event to 1 at the finale", () => {
    expect(journeyProgress(EVENTS[0].startsAt - 1)).toBe(0);
    expect(journeyProgress(EVENTS[0].startsAt)).toBe(0);
    expect(journeyProgress(EVENTS[13].startsAt)).toBe(1);
    expect(journeyProgress(EVENTS[13].startsAt + 1e9)).toBe(1);
    const mid = (EVENTS[0].startsAt + EVENTS[13].startsAt) / 2;
    expect(journeyProgress(mid)).toBeCloseTo(0.5);
  });
});
