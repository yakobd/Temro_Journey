import { describe, expect, it } from "vitest";
import { EVENT_SEEDS } from "../events-json";
import {
  MESSAGES,
  datePreview,
  diffEvent,
  formFromEvent,
  formWarnings,
  formatAuditValue,
  readEventForm,
  timePreview,
  validateEventForm,
  type EventFormInput,
  type WarningContext,
} from "./event-form";

const RESEARCH = { ...EVENT_SEEDS.find((e) => e.slug === "research-paper-1")!, published: true };
const ZEMA = { ...EVENT_SEEDS.find((e) => e.slug === "yaredawi-zema")!, published: true };
const base = (over: Partial<EventFormInput> = {}): EventFormInput => ({ ...formFromEvent(RESEARCH), ...over });
const NOW = Date.UTC(2026, 11, 1);
const ctx = (over: Partial<WarningContext> = {}): WarningContext => ({
  originalStartsAt: RESEARCH.startsAt.getTime(),
  remindersSent: 0,
  previous: null,
  next: null,
  now: NOW,
  ...over,
});

describe("formFromEvent / readEventForm", () => {
  it("shows the stored instant as the Addis date and Western time", () => {
    const f = formFromEvent(RESEARCH);
    expect(f.date).toBe("2026-12-06");
    expect(f.time).toBe("09:30");
    expect(f.venue).toBe("ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ");
    expect(formFromEvent(ZEMA).venue).toBe("");
  });

  it("reads and trims a submitted form; unticked boxes are false", () => {
    const fd = new FormData();
    fd.set("title", "  የጥናታዊ ጽሑፍ መርሐግብር ");
    fd.set("shortTitle", "ጥናታዊ ጽሑፍ");
    fd.set("date", "2026-12-06");
    fd.set("time", "09:30");
    fd.set("published", "on");
    fd.set("parts", "ሀ) አንድ\n\n ለ) ሁለት ");
    const input = readEventForm((n) => fd.get(n));
    expect(input.title).toBe("የጥናታዊ ጽሑፍ መርሐግብር");
    expect(input.published).toBe(true);
    expect(input.startTimeConfirmed).toBe(false);
    expect(input.venue).toBe("");
    const result = validateEventForm(input);
    expect(result.ok && result.data.parts).toEqual(["ሀ) አንድ", "ለ) ሁለት"]);
  });
});

describe("validateEventForm", () => {
  it("accepts the stored program unchanged, and keeps the same instant", () => {
    const result = validateEventForm(base());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.startsAt.toISOString()).toBe(RESEARCH.startsAt.toISOString());
    expect(result.data.timeLabel).toBe("ከጠዋቱ 3:30 ጀምሮ");
    expect(diffEvent(RESEARCH, result.data)).toEqual([]);
  });

  it("stores times as Addis wall-clock (UTC+3)", () => {
    const result = validateEventForm(base({ date: "2026-12-13", time: "14:00" }));
    expect(result.ok && result.data.startsAt.toISOString()).toBe("2026-12-13T11:00:00.000Z");
    expect(result.ok && result.data.timeLabel).toBe("ከቀኑ 8:00 ጀምሮ");
  });

  it("has no time label until the time is confirmed", () => {
    const result = validateEventForm(base({ startTimeConfirmed: false }));
    expect(result.ok && result.data.timeLabel).toBeNull();
  });

  it("turns empty optional fields into null", () => {
    const result = validateEventForm(base({ venue: "", topic: "", speakerTitle: "", speakerName: "", speakerPhoto: "", note: "" }));
    expect(result.ok && [result.data.venue, result.data.topic, result.data.speakerName, result.data.note]).toEqual([null, null, null, null]);
  });

  it("requires the names, date and time, in Amharic", () => {
    const result = validateEventForm(base({ title: "", shortTitle: "", date: "", time: "" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual({
      title: MESSAGES.required,
      shortTitle: MESSAGES.required,
      date: MESSAGES.required,
      time: MESSAGES.required,
    });
  });

  it("rejects impossible dates and times", () => {
    for (const date of ["2026-02-30", "2026-13-01", "06/12/2026", "1999-12-05"]) {
      const r = validateEventForm(base({ date }));
      expect(!r.ok && r.errors.date).toBe(MESSAGES.date);
    }
    for (const time of ["24:00", "9:30", "09:60", "ጠዋት"]) {
      const r = validateEventForm(base({ time }));
      expect(!r.ok && r.errors.time).toBe(MESSAGES.time);
    }
  });

  it("limits lengths, counting Ethiopic letters as one each", () => {
    expect(validateEventForm(base({ shortTitle: "ሀ".repeat(40) })).ok).toBe(true);
    const r = validateEventForm(base({ shortTitle: "ሀ".repeat(41) }));
    expect(!r.ok && r.errors.shortTitle).toBe(MESSAGES.tooLong);
  });

  it("needs a speaker name when there is a title or photo", () => {
    const r = validateEventForm(base({ speakerName: "" }));
    expect(!r.ok && r.errors.speakerName).toBe(MESSAGES.speakerNameNeeded);
  });

  it("only accepts photo paths we serve ourselves", () => {
    expect(validateEventForm(base({ speakerPhoto: "/uploads/speakers/research-paper-1-abc123.webp" })).ok).toBe(true);
    expect(validateEventForm(base({ speakerPhoto: "/images/aba-hailegabriel.jpg" })).ok).toBe(true);
    for (const bad of ["https://evil.example/x.jpg", "/uploads/../.env", "/uploads/x.svg", "javascript:alert(1)", "/other/x.webp"]) {
      const r = validateEventForm(base({ speakerPhoto: bad }));
      expect(!r.ok && r.errors.speakerPhoto).toBe(MESSAGES.photo);
    }
  });

  it("limits the sub-programs", () => {
    const r = validateEventForm(base({ parts: Array.from({ length: 13 }, (_, i) => `ክፍል ${i}`).join("\n") }));
    expect(!r.ok && r.errors.parts).toBe(MESSAGES.tooManyParts);
  });
});

describe("live previews", () => {
  it("shows the Ethiopian date and clock", () => {
    expect(datePreview("2026-12-06")).toBe("እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም");
    expect(datePreview("2026-02-30")).toBeNull();
    expect(timePreview("09:30")).toBe("ከጠዋቱ 3:30");
    expect(timePreview("18:00")).toBe("ከምሽቱ 12:00");
    expect(timePreview("")).toBeNull();
  });
});

describe("formWarnings", () => {
  it("nothing to say about the stored program", () => {
    expect(formWarnings(base(), ctx())).toEqual([]);
  });

  it("warns, without blocking, when the date is not a Sunday", () => {
    const input = base({ date: "2026-12-07" });
    const [w] = formWarnings(input, ctx());
    expect(w).toContain("ሰኞ");
    expect(w).toContain("እሑድ");
    expect(validateEventForm(input).ok).toBe(true);
  });

  it("warns when reminders were sent and the date or time changes", () => {
    expect(formWarnings(base({ time: "10:00" }), ctx({ remindersSent: 3 })).join()).toContain("ማሳሰቢያ አስቀድሞ ተልኳል");
    expect(formWarnings(base({ date: "2026-12-13" }), ctx({ remindersSent: 3 })).join()).toContain("ማሳሰቢያ አስቀድሞ ተልኳል");
    expect(formWarnings(base({ venue: "ሌላ አዳራሽ" }), ctx({ remindersSent: 3 }))).toEqual([]);
    expect(formWarnings(base({ time: "10:00" }), ctx({ remindersSent: 0 }))).toEqual([]);
  });

  it("warns when the new date breaks the stop order or is in the past", () => {
    const previous = { shortTitle: "ጉባኤ", startsAt: Date.UTC(2026, 10, 22) };
    const next = { shortTitle: "ያሬዳዊ ዜማ", startsAt: ZEMA.startsAt.getTime() };
    expect(formWarnings(base({ date: "2026-12-27" }), ctx({ next })).join()).toContain("ያሬዳዊ ዜማ");
    expect(formWarnings(base({ date: "2026-11-15" }), ctx({ previous, now: Date.UTC(2026, 10, 1) })).join()).toContain("ጉባኤ");
    expect(formWarnings(base({ date: "2026-11-29" }), ctx({ now: Date.UTC(2026, 11, 3) })).join()).toContain("አልፏል");
  });

  it("points out spellings the committee does not use", () => {
    const w = formWarnings(base({ title: "የጥናታዊ ጽሑፍ መርኃግብር", venue: "እሁድ" }), ctx());
    expect(w).toContain("«መርኃግብር» ሳይሆን «መርሐግብር» ተብሎ ይጻፍ።");
    expect(w).toContain("«እሁድ» ሳይሆን «እሑድ» ተብሎ ይጻፍ።");
  });
});

describe("audit diff", () => {
  it("lists only the changed fields, with old and new values", () => {
    const result = validateEventForm(base({ venue: "ገዳሙ አዳራሽ", time: "10:00" }));
    if (!result.ok) throw new Error("invalid");
    expect(diffEvent(RESEARCH, result.data)).toEqual([
      { field: "startsAt", old: "2026-12-06T06:30:00.000Z", new: "2026-12-06T07:00:00.000Z" },
      { field: "timeLabel", old: "ከጠዋቱ 3:30 ጀምሮ", new: "ከጠዋቱ 4:00 ጀምሮ" },
      { field: "venue", old: "ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ", new: "ገዳሙ አዳራሽ" },
    ]);
  });

  it("treats empty text and null alike, and compares lists by content", () => {
    expect(diffEvent({ ...RESEARCH, note: null, parts: ["ሀ"] }, { ...RESEARCH, note: "", parts: ["ሀ"] })).toEqual([]);
    expect(diffEvent({ ...RESEARCH, parts: ["ሀ", "ለ"] }, { ...RESEARCH, parts: ["ለ", "ሀ"] })).toEqual([
      { field: "parts", old: ["ሀ", "ለ"], new: ["ለ", "ሀ"] },
    ]);
  });

  it("records booleans and clearing a field", () => {
    expect(diffEvent(RESEARCH, { ...RESEARCH, published: false, venue: null })).toEqual([
      { field: "venue", old: "ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ", new: null },
      { field: "published", old: true, new: false },
    ]);
  });

  it("formats values for the log in Amharic", () => {
    expect(formatAuditValue("startsAt", "2026-12-06T06:30:00.000Z")).toBe("እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም ከጠዋቱ 3:30");
    expect(formatAuditValue("published", false)).toBe("አይ");
    expect(formatAuditValue("venue", null)).toBe("(ባዶ)");
    expect(formatAuditValue("parts", ["ሀ", "ለ"])).toBe("ሀ · ለ");
  });
});
