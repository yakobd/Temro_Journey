import { describe, expect, it } from "vitest";
import { MEDIA_LINK_ERROR } from "../media-links";
import { EVENT_SEEDS } from "../events-json";
import {
  AUDIT_LABELS,
  MESSAGES,
  creationChanges,
  datePreview,
  diffEvent,
  emptyNewEventForm,
  formFromEvent,
  formWarnings,
  formatAuditValue,
  isCreation,
  rangePreview,
  readEventForm,
  readNewEventForm,
  slugError,
  timePreview,
  validateEventForm,
  validateNewEventForm,
  type EventFormInput,
  type WarningContext,
} from "./event-form";

const PAGE_TEXT = {
  intro: null as string | null,
  content: [] as string[],
  goals: [] as string[],
  liveUrl: null as string | null,
  recordingUrl: null as string | null,
  showRsvpCount: false,
};
const RESEARCH = { ...EVENT_SEEDS.find((e) => e.slug === "research-paper-1")!, ...PAGE_TEXT, published: true };
const ZEMA = { ...EVENT_SEEDS.find((e) => e.slug === "yaredawi-zema")!, ...PAGE_TEXT, published: true };
const base = (over: Partial<EventFormInput> = {}): EventFormInput => ({ ...formFromEvent(RESEARCH), ...over });
const NOW = Date.UTC(2026, 11, 1);
const ctx = (over: Partial<WarningContext> = {}): WarningContext => ({
  originalStartsAt: RESEARCH.startsAt.getTime(),
  remindersSent: 0,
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
    const input = readEventForm(fd);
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

  it("accepts live and recording links only from YouTube, Facebook or Telegram, over https", () => {
    const ok = validateEventForm(base({ liveUrl: "youtube.com/live/abc", recordingUrl: "https://fb.watch/xyz/", showRsvpCount: true }));
    expect(ok.ok && [ok.data.liveUrl, ok.data.recordingUrl, ok.data.showRsvpCount]).toEqual(["https://youtube.com/live/abc", "https://fb.watch/xyz/", true]);
    const none = validateEventForm(base({ liveUrl: "", recordingUrl: " " }));
    expect(none.ok && [none.data.liveUrl, none.data.recordingUrl]).toEqual([null, null]);
    const bad = validateEventForm(base({ liveUrl: "http://youtube.com/live/abc", recordingUrl: "https://example.com/v" }));
    expect(!bad.ok && bad.errors.liveUrl).toBe(MEDIA_LINK_ERROR);
    expect(!bad.ok && bad.errors.recordingUrl).toBe(MEDIA_LINK_ERROR);
  });

  it("lists link and count changes in the audit log", () => {
    const r = validateEventForm(base({ liveUrl: "https://youtu.be/abc", showRsvpCount: true }));
    expect(r.ok && diffEvent(RESEARCH, r.data).map((c) => c.field)).toEqual(expect.arrayContaining(["liveUrl", "showRsvpCount"]));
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

  it("warns, without blocking, when the date is not a Sunday (most programs are, not all)", () => {
    const input = base({ date: "2026-12-07" });
    const [w] = formWarnings(input, ctx());
    expect(w).toBe("የመረጡት ቀን ሰኞ ነው እንጂ እሑድ አይደለም፤ ቀኑን ያረጋግጡ።");
    expect(validateEventForm(input).ok).toBe(true);
  });

  it("warns when reminders were sent and the date or time changes", () => {
    expect(formWarnings(base({ time: "10:00" }), ctx({ remindersSent: 3 })).join()).toContain("ማሳሰቢያ አስቀድሞ ተልኳል");
    expect(formWarnings(base({ date: "2026-12-13" }), ctx({ remindersSent: 3 })).join()).toContain("ማሳሰቢያ አስቀድሞ ተልኳል");
    expect(formWarnings(base({ venue: "ሌላ አዳራሽ" }), ctx({ remindersSent: 3 }))).toEqual([]);
    expect(formWarnings(base({ time: "10:00" }), ctx({ remindersSent: 0 }))).toEqual([]);
  });

  it("warns when the new date is in the past", () => {
    expect(formWarnings(base({ date: "2026-11-29" }), ctx({ now: Date.UTC(2026, 11, 3) })).join()).toContain("አልፏል");
  });

  it("says nothing about the stop order: a moved program takes its place by date", () => {
    expect(formWarnings(base({ date: "2027-02-28" }), ctx())).toEqual([]);
    expect(formWarnings(base({ date: "2027-02-28" }), ctx({ originalStartsAt: null }))).toEqual([]);
  });

  it("points out spellings the committee does not use", () => {
    const w = formWarnings(base({ title: "የጥናታዊ ጽሑፍ መርኃግብር", venue: "እሁድ" }), ctx());
    expect(w).toContain("«መርኃግብር» ሳይሆን «መርሐግብር» ተብሎ ይጻፍ።");
    expect(w).toContain("«እሁድ» ሳይሆን «እሑድ» ተብሎ ይጻፍ።");
  });
});

describe("program page text: intro, ይዘት and ዓላማ", () => {
  const withLines = (content: string[], goals: string[] = [], intro = "") => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(formFromEvent(RESEARCH))) if (typeof v === "string") fd.set(k, v);
    fd.set("published", "on");
    fd.set("intro", intro);
    content.forEach((line) => fd.append("content", line));
    goals.forEach((line) => fd.append("goals", line));
    return readEventForm(fd);
  };

  it("reads the lines in their order, trimmed, without empty ones", () => {
    const input = withLines(["  ሁለተኛ ", "", "አንደኛ"], ["ዓላማ"], " መግቢያ ");
    expect(input.content).toEqual(["ሁለተኛ", "አንደኛ"]);
    const r = validateEventForm(input);
    expect(r.ok && [r.data.intro, r.data.content, r.data.goals]).toEqual(["መግቢያ", ["ሁለተኛ", "አንደኛ"], ["ዓላማ"]]);
  });

  it("empty intro is null, no lines are empty lists", () => {
    const r = validateEventForm(withLines([]));
    expect(r.ok && [r.data.intro, r.data.content, r.data.goals]).toEqual([null, [], []]);
  });

  it("limits the number and the length of lines", () => {
    const many = validateEventForm(withLines(Array.from({ length: 21 }, (_, i) => `መስመር ${i}`)));
    expect(!many.ok && many.errors.content).toBe(MESSAGES.tooManyItems);
    const long = validateEventForm(withLines([], ["ሀ".repeat(301)]));
    expect(!long.ok && long.errors.goals).toBe(MESSAGES.itemTooLong);
    expect(validateEventForm(withLines([], ["ሀ".repeat(300)])).ok).toBe(true);
  });

  it("round-trips through the form, and checks the committee's spelling in them too", () => {
    const stored = { ...RESEARCH, intro: "መግቢያ", content: ["ሀ", "ለ"], goals: ["ሐ"] };
    expect(formFromEvent(stored)).toMatchObject({ intro: "መግቢያ", content: ["ሀ", "ለ"], goals: ["ሐ"] });
    expect(formWarnings(base({ content: ["የእሁድ መርሐግብር"] }), ctx())).toContain("«እሁድ» ሳይሆን «እሑድ» ተብሎ ይጻፍ።");
  });

  it("records added, removed and reordered lines in the audit log", () => {
    const before = { ...RESEARCH, content: ["ሀ", "ለ"] };
    expect(diffEvent(before, { ...before, content: ["ለ", "ሀ"] })).toEqual([{ field: "content", old: ["ሀ", "ለ"], new: ["ለ", "ሀ"] }]);
    expect(diffEvent(before, { ...before, intro: "አዲስ", goals: ["ሐ"] })).toEqual([
      { field: "intro", old: null, new: "አዲስ" },
      { field: "goals", old: [], new: ["ሐ"] },
    ]);
    expect(AUDIT_LABELS.content).toBe("ይዘት");
    expect(AUDIT_LABELS.monthName).toBe("የወሩ ስያሜ");
    expect(formatAuditValue("content", [])).toBe("(ባዶ)");
  });
});

describe("programs of several days", () => {
  it("stores the last day as a calendar date, and previews the whole program", () => {
    const r = validateEventForm(base({ date: "2027-01-18", endDate: "2027-01-19" }));
    expect(r.ok && r.data.endDate?.toISOString()).toBe("2027-01-19T00:00:00.000Z");
    expect(rangePreview("2027-01-18", "2027-01-19")).toBe("ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩ ቀን ፳፻፲፱ ዓ.ም");
  });

  it("an empty last day, or the same day as the first, is a one-day program", () => {
    const empty = validateEventForm(base({ endDate: "" }));
    expect(empty.ok && empty.data.endDate).toBeNull();
    const same = validateEventForm(base({ endDate: "2026-12-06" }));
    expect(same.ok && same.data.endDate).toBeNull();
  });

  it("refuses a last day before the first, or more than two weeks on", () => {
    const before = validateEventForm(base({ endDate: "2026-12-05" }));
    expect(!before.ok && before.errors.endDate).toBe(MESSAGES.endBeforeStart);
    const far = validateEventForm(base({ endDate: "2026-12-20" }));
    expect(!far.ok && far.errors.endDate).toBe(MESSAGES.endTooFar);
    expect(validateEventForm(base({ endDate: "2026-12-19" })).ok).toBe(true);
    const bad = validateEventForm(base({ endDate: "2026-12-32" }));
    expect(!bad.ok && bad.errors.endDate).toBe(MESSAGES.date);
  });

  it("round-trips the last day through the form", () => {
    expect(formFromEvent({ ...RESEARCH, endDate: new Date(Date.UTC(2026, 11, 7)) }).endDate).toBe("2026-12-07");
    expect(formFromEvent(RESEARCH).endDate).toBe("");
  });
});

describe("new programs", () => {
  const timket = (over: Record<string, string> = {}) => {
    const fd = new FormData();
    const values: Record<string, string> = {
      slug: "timket-exhibition",
      title: "የጥምቀት ዐውደ ርእይ",
      shortTitle: "ጥምቀት ዐውደ ርእይ",
      date: "2027-01-18",
      endDate: "2027-01-19",
      time: "09:30",
      venue: "ጃንሆይ ሜዳ",
      published: "on",
      ...over,
    };
    for (const [k, v] of Object.entries(values)) fd.set(k, v);
    return readNewEventForm(fd);
  };

  it("accepts the Timket exhibition", () => {
    const r = validateNewEventForm(timket());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.slug).toBe("timket-exhibition");
    expect(r.data).toMatchObject({ venue: "ጃንሆይ ሜዳ", startTimeConfirmed: false, timeLabel: null, published: true });
    expect(r.data.startsAt.toISOString()).toBe("2027-01-18T06:30:00.000Z");
    expect(r.data.endDate?.toISOString()).toBe("2027-01-19T00:00:00.000Z");
  });

  it("slugs: Latin lowercase letters, digits and single hyphens (capitals are lowered)", () => {
    expect(timket({ slug: " Timket-Exhibition " }).slug).toBe("timket-exhibition");
    for (const ok of ["abc", "research-paper-4", "a1-b2"]) expect(slugError(ok)).toBeNull();
    for (const bad of ["ab", "ጥምቀት", "timket exhibition", "timket_exhibition", "-timket", "timket-", "a--b", "x".repeat(51)]) {
      expect(slugError(bad)).toBe(MESSAGES.slugFormat);
    }
    expect(slugError("")).toBe(MESSAGES.required);
    expect(slugError("new")).toBe(MESSAGES.slugTaken);
  });

  it("reports the slug together with the other fields' errors", () => {
    const r = validateNewEventForm(timket({ slug: "ጥምቀት", title: "" }));
    expect(!r.ok && r.errors).toEqual({ slug: MESSAGES.slugFormat, title: MESSAGES.required });
  });

  it("starts blank and published, at the 09:30 placeholder", () => {
    expect(emptyNewEventForm()).toMatchObject({ slug: "", date: "", endDate: "", time: "09:30", published: true, startTimeConfirmed: false });
  });

  it("the audit entry that creates a program has its slug and every field it was created with", () => {
    const r = validateNewEventForm(timket());
    if (!r.ok) throw new Error("invalid");
    const changes = creationChanges(r.slug, r.data);
    expect(changes[0]).toEqual({ field: "slug", old: null, new: "timket-exhibition" });
    expect(changes).toContainEqual({ field: "endDate", old: null, new: "2027-01-19" });
    expect(changes).toContainEqual({ field: "venue", old: null, new: "ጃንሆይ ሜዳ" });
    expect(isCreation(changes)).toBe(true);
    expect(isCreation(diffEvent(RESEARCH, { ...RESEARCH, venue: "ሌላ" }))).toBe(false);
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

  it("records the last day of a program as a calendar date", () => {
    expect(diffEvent(RESEARCH, { ...RESEARCH, endDate: new Date(Date.UTC(2026, 11, 7)) })).toEqual([
      { field: "endDate", old: null, new: "2026-12-07" },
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
    expect(formatAuditValue("endDate", "2027-01-19")).toBe("ማክሰኞ ጥር ፲፩ ቀን ፳፻፲፱ ዓ.ም");
  });
});
