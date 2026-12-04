import { describe, expect, it } from "vitest";
import { addisInstant } from "./ethiopian-date";
import { eventsFromJson } from "./events-json";
import {
  LIVE_WINDOW_MS,
  getNextEvent,
  getStatus,
  journeyProgress,
  toJubileeEvent,
  toJubileeEvents,
  type EventRecord,
} from "./events";

const HOUR = 3_600_000;
const EVENTS = eventsFromJson();

describe("toJubileeEvent", () => {
  const record: EventRecord = {
    slug: "x",
    order: 2,
    title: "የጥናታዊ ጽሑፍ መርሐግብር",
    shortTitle: "ጥናታዊ ጽሑፍ",
    startsAt: new Date("2026-12-06T06:30:00.000Z"),
    startTimeConfirmed: true,
    timeLabel: "ከጠዋቱ 3:30 ጀምሮ",
    venue: null,
    topic: null,
    topicSubtitle: null,
    speakerTitle: "ፕሮፌሰር",
    speakerName: "አባ ኃይለ ገብርኤል",
    speakerPhoto: null,
    parts: [],
    isFinale: false,
  };

  it("turns the timestamp into ms and derives the Ethiopian date", () => {
    const e = toJubileeEvent(record);
    expect(e.startsAt).toBe(Date.UTC(2026, 11, 6, 6, 30));
    expect(e.ec).toEqual({ year: 2019, month: 3, day: 27 });
  });

  it("groups the speaker fields, or leaves no speaker", () => {
    expect(toJubileeEvent(record).speaker).toEqual({ title: "ፕሮፌሰር", name: "አባ ኃይለ ገብርኤል", photo: null });
    expect(toJubileeEvent({ ...record, speakerName: null }).speaker).toBeNull();
  });

  it("uses the Addis date near midnight UTC", () => {
    // 22:00 UTC on 5 Dec is 01:00 on 6 Dec in Addis
    expect(toJubileeEvent({ ...record, startsAt: Date.UTC(2026, 11, 5, 22) }).ec.day).toBe(27);
  });

  it("sorts by start time", () => {
    const later = { ...record, slug: "later", startsAt: Date.UTC(2027, 0, 1) };
    expect(toJubileeEvents([later, record]).map((e) => e.slug)).toEqual(["x", "later"]);
  });
});

describe("getStatus", () => {
  const [first, second, third] = EVENTS;
  const finale = EVENTS[EVENTS.length - 1];

  it("before the journey: first is next, the rest upcoming", () => {
    const now = first.startsAt - 10 * 24 * HOUR;
    expect(getStatus(first, now, EVENTS)).toBe("next");
    expect(EVENTS.slice(1).every((e) => getStatus(e, now, EVENTS) === "upcoming")).toBe(true);
  });

  it("is live from the start until six hours later", () => {
    expect(getStatus(second, second.startsAt - 1, EVENTS)).toBe("next");
    expect(getStatus(second, second.startsAt, EVENTS)).toBe("live");
    expect(getStatus(second, second.startsAt + LIVE_WINDOW_MS, EVENTS)).toBe("live");
    expect(getStatus(second, second.startsAt + LIVE_WINDOW_MS + 1, EVENTS)).toBe("past");
  });

  it("has no next event while one is live", () => {
    const now = second.startsAt + HOUR;
    expect(getStatus(first, now, EVENTS)).toBe("past");
    expect(getStatus(second, now, EVENTS)).toBe("live");
    expect(getStatus(third, now, EVENTS)).toBe("upcoming");
    expect(getNextEvent(now, EVENTS)?.slug).toBe(second.slug);
  });

  it("moves next on once the live window ends", () => {
    const now = second.startsAt + LIVE_WINDOW_MS + 1;
    expect(getStatus(second, now, EVENTS)).toBe("past");
    expect(getStatus(third, now, EVENTS)).toBe("next");
  });

  it("on 2026-12-03 the research paper is next", () => {
    const now = addisInstant({ year: 2026, month: 12, day: 3 }, 12);
    expect(EVENTS.map((e) => getStatus(e, now, EVENTS))).toEqual([
      "past", "next", ...Array<string>(12).fill("upcoming"),
    ]);
  });

  it("after the finale everything is past", () => {
    const now = finale.startsAt + LIVE_WINDOW_MS + 1;
    expect(EVENTS.every((e) => getStatus(e, now, EVENTS) === "past")).toBe(true);
    expect(getNextEvent(now, EVENTS)).toBeUndefined();
  });

  it("works on a shorter list (e.g. some events unpublished)", () => {
    const list = [third, finale];
    expect(getStatus(finale, third.startsAt - 1, list)).toBe("upcoming");
    expect(getStatus(finale, third.startsAt + LIVE_WINDOW_MS + 1, list)).toBe("next");
  });
});

describe("journeyProgress", () => {
  it("runs from 0 at the first event to 1 at the finale", () => {
    expect(journeyProgress(EVENTS[0].startsAt - 1, EVENTS)).toBe(0);
    expect(journeyProgress(EVENTS[0].startsAt, EVENTS)).toBe(0);
    expect(journeyProgress(EVENTS[13].startsAt, EVENTS)).toBe(1);
    expect(journeyProgress(EVENTS[13].startsAt + 1e9, EVENTS)).toBe(1);
    const mid = (EVENTS[0].startsAt + EVENTS[13].startsAt) / 2;
    expect(journeyProgress(mid, EVENTS)).toBeCloseTo(0.5);
  });

  it("does not divide by zero with a single event", () => {
    const one = [EVENTS[0]];
    expect(journeyProgress(EVENTS[0].startsAt - 1, one)).toBe(0);
    expect(journeyProgress(EVENTS[0].startsAt, one)).toBe(1);
  });
});
