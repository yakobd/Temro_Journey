import { describe, expect, it } from "vitest";
import { addisInstant } from "./ethiopian-date";
import { eventsFromJson } from "./events-json";
import {
  LIVE_WINDOW_MS,
  eventEndsAt,
  getNextEvent,
  getStatus,
  journeyProgress,
  stopNumbers,
  toJubileeEvent,
  toJubileeEvents,
  type EventRecord,
} from "./events";

const HOUR = 3_600_000;
const EVENTS = eventsFromJson();

describe("toJubileeEvent", () => {
  const record: EventRecord = {
    slug: "x",
    title: "የጥናታዊ ጽሑፍ መርሐግብር",
    shortTitle: "ጥናታዊ ጽሑፍ",
    startsAt: new Date("2026-12-06T06:30:00.000Z"),
    endDate: null,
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

  it("keeps the last day of a program of several days, as a calendar date", () => {
    const e = toJubileeEvent({ ...record, endDate: new Date(Date.UTC(2026, 11, 7)) });
    expect(e.endDate).toEqual({ year: 2026, month: 12, day: 7 });
  });

  it("treats an end date on (or before) the first day as a one-day program", () => {
    expect(toJubileeEvent({ ...record, endDate: new Date(Date.UTC(2026, 11, 6)) }).endDate).toBeNull();
    expect(toJubileeEvent({ ...record, endDate: new Date(Date.UTC(2026, 11, 1)) }).endDate).toBeNull();
  });
});

describe("stop numbers follow date order", () => {
  const at = (month: number, day: number) => addisInstant({ year: 2027, month, day }, 9, 30);
  const rec = (slug: string, startsAt: number): EventRecord => ({ ...EVENTS_RECORD, slug, startsAt });
  const EVENTS_RECORD: EventRecord = {
    slug: "", title: "t", shortTitle: "t", startsAt: 0, endDate: null, startTimeConfirmed: false, timeLabel: null,
    venue: null, topic: null, topicSubtitle: null, speakerTitle: null, speakerName: null, speakerPhoto: null, parts: [], isFinale: false,
  };

  it("numbers the published programs 1, 2, 3… by date, whatever order they come in", () => {
    const list = toJubileeEvents([rec("c", at(3, 7)), rec("a", at(1, 3)), rec("b", at(2, 7))]);
    expect(list.map((e) => [e.slug, e.order])).toEqual([["a", 1], ["b", 2], ["c", 3]]);
  });

  it("a new program lands in its place by date, and the later ones move up one", () => {
    const list = toJubileeEvents([rec("a", at(1, 3)), rec("b", at(2, 7)), rec("new", at(1, 18))]);
    expect(list.map((e) => [e.slug, e.order])).toEqual([["a", 1], ["new", 2], ["b", 3]]);
  });

  it("a moved program takes its new place", () => {
    const list = toJubileeEvents([rec("a", at(1, 3)), rec("moved", at(2, 28)), rec("b", at(2, 7))]);
    expect(list.map((e) => e.slug)).toEqual(["a", "b", "moved"]);
    expect(list.map((e) => e.order)).toEqual([1, 2, 3]);
  });

  it("stopNumbers skips unpublished programs (no gap) and ignores the input order", () => {
    const rows = [
      { id: 10, slug: "late", startsAt: new Date(at(3, 1)), published: true },
      { id: 11, slug: "cancelled", startsAt: new Date(at(2, 1)), published: false },
      { id: 12, slug: "early", startsAt: new Date(at(1, 1)), published: true },
    ];
    const stops = stopNumbers(rows);
    expect([stops.get(12), stops.get(10), stops.get(11)]).toEqual([1, 2, undefined]);
  });

  it("the fallback list (events.json) numbers the 14 published programs by date", () => {
    expect(EVENTS.map((e) => e.order)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(EVENTS.find((e) => e.slug === "timket-exhibition")!.order).toBe(5);
    expect(EVENTS.find((e) => e.slug === "panel-discussion")!.order).toBe(9);
    expect(EVENTS.some((e) => e.slug === "research-paper-3")).toBe(false);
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

describe("getStatus: a program of two days", () => {
  // ጥር ፲ and ፲፩ (Monday 2027-01-18 from 09:30 Addis, and Tuesday 2027-01-19).
  const timket = EVENTS.find((e) => e.slug === "timket-exhibition")!;
  const after = EVENTS[EVENTS.indexOf(timket) + 1];
  const addis = (day: number, hour: number, minute = 0) => addisInstant({ year: 2027, month: 1, day }, hour, minute);

  it("has its last day", () => {
    expect(timket.endDate).toEqual({ year: 2027, month: 1, day: 19 });
    expect(eventEndsAt(timket)).toBe(addis(20, 0));
  });

  it("is next until its start, then live until the end of its last day (Addis), then past", () => {
    expect(getStatus(timket, timket.startsAt - 1, EVENTS)).toBe("next");
    expect(getStatus(timket, timket.startsAt, EVENTS)).toBe("live");
    expect(getStatus(timket, addis(18, 23, 59), EVENTS)).toBe("live");
    expect(getStatus(timket, addis(19, 0), EVENTS)).toBe("live");
    expect(getStatus(timket, addis(19, 18), EVENTS)).toBe("live");
    expect(getStatus(timket, addis(20, 0) - 1, EVENTS)).toBe("live");
    expect(getStatus(timket, addis(20, 0), EVENTS)).toBe("past");
  });

  it("stays the destination on its second day; the next program is next only after it", () => {
    expect(getNextEvent(addis(19, 12), EVENTS)?.slug).toBe(timket.slug);
    expect(getStatus(after, addis(19, 12), EVENTS)).toBe("upcoming");
    expect(getStatus(after, addis(20, 0), EVENTS)).toBe("next");
  });

  it("a one-day program is still over six hours after its start", () => {
    const zema = EVENTS.find((e) => e.slug === "yaredawi-zema")!;
    expect(eventEndsAt(zema)).toBe(zema.startsAt + LIVE_WINDOW_MS);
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
