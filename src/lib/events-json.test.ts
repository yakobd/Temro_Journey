import { describe, expect, it } from "vitest";
import rawFile from "../../reference/events.json";
import { ethiopianMonthName, toAddis } from "./ethiopian-date";
import { EVENT_SEEDS, eventsFromJson, parseEventsFile, seedUpdateData, type RawEventsFile } from "./events-json";

const pad = (n: number) => String(n).padStart(2, "0");

describe("events.json", () => {
  it("has 14 events in date order", () => {
    const events = eventsFromJson();
    expect(events).toHaveLength(14);
    for (let i = 1; i < events.length; i++) expect(events[i].startsAt).toBeGreaterThan(events[i - 1].startsAt);
    expect(events.map((e) => e.order)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
  });

  it("starts each event at its Addis Ababa date and time, on a Sunday", () => {
    for (const raw of rawFile.events) {
      const seed = EVENT_SEEDS.find((s) => s.slug === raw.slug)!;
      const a = toAddis(seed.startsAt);
      expect(a.weekday).toBe(0);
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
    const rp = EVENT_SEEDS.find((s) => s.slug === "research-paper-1")!;
    expect(rp.startsAt.toISOString()).toBe("2026-12-06T06:30:00.000Z");
  });

  it("only has confirmed details for the research paper", () => {
    expect(EVENT_SEEDS.filter((e) => e.startTimeConfirmed).map((e) => e.slug)).toEqual(["research-paper-1"]);
    const rp = eventsFromJson().find((e) => e.slug === "research-paper-1")!;
    expect(rp.speaker).toEqual({ title: "ፕሮፌሰር", name: "አባ ኃይለ ገብርኤል", photo: "/images/aba-hailegabriel.jpg" });
    expect(rp.venue).not.toBeNull();
  });

  it("marks only the closing ceremony as the finale", () => {
    expect(EVENT_SEEDS.filter((e) => e.isFinale).map((e) => e.slug)).toEqual(["closing-ceremony"]);
  });

  it("keeps the flyer notes for the committee", () => {
    expect(EVENT_SEEDS.find((e) => e.slug === "thanksgiving")!.note).toMatch(/confirm/);
  });

  it("rejects an Ethiopian date that does not match the Gregorian date", () => {
    const bad = structuredClone(rawFile) as RawEventsFile;
    bad.events[0].ec.day = 14;
    expect(() => parseEventsFile(bad)).toThrow(/does not match/);
  });

  it("rejects a date that is not a Sunday", () => {
    const bad = structuredClone(rawFile) as RawEventsFile;
    bad.events[0].date = "2026-11-23";
    bad.events[0].ec.day = 14;
    expect(() => parseEventsFile(bad)).toThrow(/not a Sunday/);
  });

  it("rejects duplicate slugs", () => {
    const bad = structuredClone(rawFile) as RawEventsFile;
    bad.events[1].slug = bad.events[0].slug;
    expect(() => parseEventsFile(bad)).toThrow(/duplicate/);
  });
});

describe("seedUpdateData", () => {
  it("always writes the core fields", () => {
    const data = seedUpdateData(EVENT_SEEDS[0]);
    expect(Object.keys(data).sort()).toEqual(
      ["isFinale", "note", "order", "parts", "shortTitle", "startTimeConfirmed", "startsAt", "title"].sort(),
    );
  });

  it("writes optional details only when events.json has them", () => {
    const rp = seedUpdateData(EVENT_SEEDS.find((s) => s.slug === "research-paper-1")!);
    expect(rp).toMatchObject({ venue: "ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ", speakerName: "አባ ኃይለ ገብርኤል" });

    const plain = seedUpdateData(EVENT_SEEDS.find((s) => s.slug === "arts")!);
    expect(plain).not.toHaveProperty("venue");
    expect(plain).not.toHaveProperty("topic");
    expect(plain).not.toHaveProperty("speakerName");
  });

  it("never touches published", () => {
    for (const s of EVENT_SEEDS) expect(seedUpdateData(s)).not.toHaveProperty("published");
  });
});
