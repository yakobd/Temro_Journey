import { describe, expect, it } from "vitest";
import rawFile from "../../reference/events.json";
import { ethiopianMonthName, toAddis } from "./ethiopian-date";
import {
  EVENT_SEEDS,
  eventsFromJson,
  parseEventsFile,
  seedCreateData,
  seedUpdateData,
  type RawEventsFile,
} from "./events-json";

const pad = (n: number) => String(n).padStart(2, "0");
const seed = (slug: string) => EVENT_SEEDS.find((s) => s.slug === slug)!;

describe("events.json", () => {
  it("lists 15 programs, 14 of them published, in date order", () => {
    expect(EVENT_SEEDS).toHaveLength(15);
    const events = eventsFromJson();
    expect(events).toHaveLength(14);
    for (let i = 1; i < events.length; i++) expect(events[i].startsAt).toBeGreaterThan(events[i - 1].startsAt);
  });

  it("has the committee's schedule change: Timket added, the panel moved, research paper 3 cancelled", () => {
    const timket = seed("timket-exhibition");
    expect(timket).toMatchObject({ title: "የጥምቀት ዐውደ ርእይ", shortTitle: "ጥምቀት ዐውደ ርእይ", venue: "ጃንሆይ ሜዳ", startTimeConfirmed: false });
    expect(timket.startsAt.toISOString()).toBe("2027-01-18T06:30:00.000Z");
    expect(timket.endDate?.toISOString()).toBe("2027-01-19T00:00:00.000Z");

    expect(seed("panel-discussion").startsAt.toISOString()).toBe("2027-02-28T06:30:00.000Z");
    expect(seed("research-paper-3").published).toBe(false);
    expect(eventsFromJson().map((e) => e.slug)).not.toContain("research-paper-3");
  });

  it("starts each program at its Addis Ababa date and time", () => {
    for (const raw of rawFile.events) {
      const a = toAddis(seed(raw.slug).startsAt);
      expect(`${a.year}-${pad(a.month)}-${pad(a.day)}`).toBe(raw.date);
      expect(`${pad(a.hour)}:${pad(a.minute)}`).toBe(raw.startTime);
    }
  });

  it("derives the Ethiopian date stored in events.json", () => {
    for (const e of eventsFromJson()) {
      const raw = rawFile.events.find((r) => r.slug === e.slug)!;
      expect(e.ec).toEqual({ year: raw.ec.year, month: raw.ec.month, day: raw.ec.day });
      expect(ethiopianMonthName(e.ec.month)).toBe(raw.ec.monthName);
    }
  });

  it("stores 09:30 Addis as 06:30 UTC", () => {
    expect(seed("research-paper-1").startsAt.toISOString()).toBe("2026-12-06T06:30:00.000Z");
  });

  it("only has a confirmed time for the research paper", () => {
    expect(EVENT_SEEDS.filter((e) => e.startTimeConfirmed).map((e) => e.slug)).toEqual(["research-paper-1"]);
    const rp = eventsFromJson().find((e) => e.slug === "research-paper-1")!;
    expect(rp.speaker).toEqual({ title: "ፕሮፌሰር", name: "አባ ኃይለ ገብርኤል", photo: "/images/aba-hailegabriel.jpg" });
    expect(rp.venue).not.toBeNull();
  });

  it("marks only the closing ceremony as the finale", () => {
    expect(EVENT_SEEDS.filter((e) => e.isFinale).map((e) => e.slug)).toEqual(["closing-ceremony"]);
  });

  it("keeps the flyer notes for the committee", () => {
    expect(seed("thanksgiving").note).toMatch(/confirm/);
  });

  it("rejects an Ethiopian date that does not match the Gregorian date", () => {
    const bad = structuredClone(rawFile) as RawEventsFile;
    bad.events[0].ec.day = 14;
    expect(() => parseEventsFile(bad)).toThrow(/does not match/);
  });

  it("accepts a program on another weekday than Sunday", () => {
    const file = structuredClone(rawFile) as RawEventsFile;
    file.events[0].date = "2026-11-23";
    file.events[0].ec.day = 14;
    expect(toAddis(parseEventsFile(file)[0].startsAt).weekday).toBe(1);
  });

  it("checks the last day against its Ethiopian date, and that it comes after the first", () => {
    const wrongEc = structuredClone(rawFile) as RawEventsFile;
    wrongEc.events.find((e) => e.slug === "timket-exhibition")!.ecEnd!.day = 12;
    expect(() => parseEventsFile(wrongEc)).toThrow(/ecEnd does not match/);

    const backwards = structuredClone(rawFile) as RawEventsFile;
    const t = backwards.events.find((e) => e.slug === "timket-exhibition")!;
    t.endDate = "2027-01-17";
    t.ecEnd = { year: 2019, month: 5, day: 9 };
    expect(() => parseEventsFile(backwards)).toThrow(/must be after/);
  });

  it("rejects duplicate slugs", () => {
    const bad = structuredClone(rawFile) as RawEventsFile;
    bad.events[1].slug = bad.events[0].slug;
    expect(() => parseEventsFile(bad)).toThrow(/duplicate/);
  });
});

describe("seed data", () => {
  it("always writes the core fields, never the old order", () => {
    const data = seedUpdateData(EVENT_SEEDS[0]);
    expect(Object.keys(data).sort()).toEqual(
      ["endDate", "isFinale", "note", "parts", "shortTitle", "startTimeConfirmed", "startsAt", "title"].sort(),
    );
  });

  it("writes optional details only when events.json has them", () => {
    const rp = seedUpdateData(seed("research-paper-1"));
    expect(rp).toMatchObject({ venue: "ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ", speakerName: "አባ ኃይለ ገብርኤል" });

    const plain = seedUpdateData(seed("arts"));
    expect(plain).not.toHaveProperty("venue");
    expect(plain).not.toHaveProperty("topic");
    expect(plain).not.toHaveProperty("speakerName");
  });

  it("follows published where events.json states it, and leaves it alone otherwise", () => {
    expect(seedUpdateData(seed("research-paper-3"))).toMatchObject({ published: false });
    expect(seedUpdateData(seed("arts"))).not.toHaveProperty("published");
  });

  it("creates new programs published unless events.json says otherwise", () => {
    expect(seedCreateData(seed("timket-exhibition")).published).toBe(true);
    expect(seedCreateData(seed("research-paper-3")).published).toBe(false);
    expect(seedCreateData(seed("arts"))).not.toHaveProperty("order");
  });
});
