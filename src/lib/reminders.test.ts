import { describe, expect, it } from "vitest";
import { ethiopianDateAt, toAddis } from "./ethiopian-date";
import { eventsFromJson } from "./events-json";
import { REMINDER_OFFSET_LABELS, reminderDeadline, reminderPlan, reminderSchedule, reminderTimeLabel } from "./reminders";

const EVENTS = eventsFromJson();
const bySlug = (slug: string) => EVENTS.find((e) => e.slug === slug)!;
// Program 2, እሑድ ኅዳር ፳፯ 2019 (2026-12-06), 09:30 Addis
const RESEARCH = bySlug("research-paper-1");

describe("reminderSchedule", () => {
  it("puts reminders 14, 7 and 3 days before at 09:00, and the evening before at 18:00 (Addis)", () => {
    const schedule = reminderSchedule(RESEARCH);
    expect(schedule.map((r) => r.offsetDays)).toEqual([14, 7, 3, 1]);
    expect(schedule.map((r) => new Date(r.at).toISOString())).toEqual([
      "2026-11-22T06:00:00.000Z",
      "2026-11-29T06:00:00.000Z",
      "2026-12-03T06:00:00.000Z",
      "2026-12-05T15:00:00.000Z",
    ]);
  });

  it("gives the right Ethiopian days and weekdays", () => {
    const schedule = reminderSchedule(RESEARCH);
    expect(schedule.map((r) => ethiopianDateAt(r.at))).toEqual([
      { year: 2019, month: 3, day: 13 },
      { year: 2019, month: 3, day: 20 },
      { year: 2019, month: 3, day: 24 },
      { year: 2019, month: 3, day: 26 },
    ]);
    // Sunday, Sunday, Thursday, Saturday
    expect(schedule.map((r) => toAddis(r.at).weekday)).toEqual([0, 0, 4, 6]);
  });

  it("uses the fixed send hours regardless of the program's start time", () => {
    for (const e of EVENTS) {
      expect(reminderSchedule(e).map((r) => toAddis(r.at).hour)).toEqual([9, 9, 9, 18]);
    }
  });

  it("labels the send times on the Ethiopian clock", () => {
    expect(reminderTimeLabel(14)).toBe("ከጠዋቱ 3:00");
    expect(reminderTimeLabel(3)).toBe("ከጠዋቱ 3:00");
    expect(reminderTimeLabel(1)).toBe("ከምሽቱ 12:00");
  });

  it("says the offsets in words, not numerals", () => {
    expect(Object.values(REMINDER_OFFSET_LABELS)).toEqual(["ከአንድ ቀን በፊት", "ከሦስት ቀን በፊት", "ከአንድ ሳምንት በፊት", "ከሁለት ሳምንት በፊት"]);
  });
});

describe("reminderDeadline", () => {
  it("is 21:00 Addis the same day, for the morning and the evening reminders", () => {
    const [r14, , , r1] = reminderSchedule(RESEARCH);
    expect(new Date(reminderDeadline(r14.at)).toISOString()).toBe("2026-11-22T18:00:00.000Z");
    expect(new Date(reminderDeadline(r1.at)).toISOString()).toBe("2026-12-05T18:00:00.000Z");
  });
});

describe("reminderPlan", () => {
  const [r14, r7, r3, r1] = reminderSchedule(RESEARCH);

  it("keeps all four when subscribing early", () => {
    expect(reminderPlan(RESEARCH, Date.UTC(2026, 10, 1))).toHaveLength(4);
  });

  it("leaves out reminders already due", () => {
    expect(reminderPlan(RESEARCH, Date.UTC(2026, 10, 25)).map((r) => r.offsetDays)).toEqual([7, 3, 1]);
    expect(reminderPlan(RESEARCH, Date.UTC(2026, 11, 4)).map((r) => r.offsetDays)).toEqual([1]);
  });

  it("still promises the evening-before reminder two days before", () => {
    expect(reminderPlan(RESEARCH, Date.parse("2026-12-04T12:00:00+03:00")).map((r) => r.offsetDays)).toEqual([1]);
  });

  it("treats a reminder due exactly now as past, and one a millisecond later as coming", () => {
    expect(reminderPlan(RESEARCH, r7.at).map((r) => r.offsetDays)).toEqual([3, 1]);
    expect(reminderPlan(RESEARCH, r7.at - 1).map((r) => r.offsetDays)).toEqual([7, 3, 1]);
    expect(reminderPlan(RESEARCH, r14.at - 1)).toHaveLength(4);
    expect(reminderPlan(RESEARCH, r3.at).map((r) => r.offsetDays)).toEqual([1]);
    expect(reminderPlan(RESEARCH, r1.at)).toEqual([]);
  });

  it("is empty once the program has started", () => {
    expect(reminderPlan(RESEARCH, RESEARCH.startsAt + 1)).toEqual([]);
  });
});

describe("a program of two days (the Timket exhibition, ሰኞ ጥር ፲ and ማክሰኞ ጥር ፲፩)", () => {
  const TIMKET = bySlug("timket-exhibition");
  const iso = (at: number) => new Date(at).toISOString();

  it("counts every reminder to the first day", () => {
    expect(TIMKET.endDate).toEqual({ year: 2027, month: 1, day: 19 });
    expect(reminderSchedule(TIMKET).map((r) => iso(r.at))).toEqual([
      "2027-01-04T06:00:00.000Z",
      "2027-01-11T06:00:00.000Z",
      "2027-01-15T06:00:00.000Z",
      "2027-01-17T15:00:00.000Z",
    ]);
  });

  it("plans only what is still ahead, and nothing once the first day has begun", () => {
    expect(reminderPlan(TIMKET, Date.parse("2027-01-12T12:00:00+03:00")).map((r) => r.offsetDays)).toEqual([3, 1]);
    expect(reminderPlan(TIMKET, Date.parse("2027-01-18T12:00:00+03:00"))).toEqual([]);
    expect(reminderPlan(TIMKET, Date.parse("2027-01-19T08:00:00+03:00"))).toEqual([]);
  });
});
