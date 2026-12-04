import { describe, expect, it } from "vitest";
import { ethiopianDateAt, toAddis } from "./ethiopian-date";
import { eventsFromJson } from "./events-json";
import { REMINDER_TIME_LABEL, reminderPlan, reminderSchedule } from "./reminders";

const EVENTS = eventsFromJson();
const bySlug = (slug: string) => EVENTS.find((e) => e.slug === slug)!;
// Program 2, እሑድ ኅዳር ፳፯ 2019 (2026-12-06), 09:30 Addis
const RESEARCH = bySlug("research-paper-1");

describe("reminderSchedule", () => {
  it("puts reminders 14, 7 and 3 calendar days before, at 09:00 Addis", () => {
    const schedule = reminderSchedule(RESEARCH);
    expect(schedule.map((r) => r.offsetDays)).toEqual([14, 7, 3]);
    expect(schedule.map((r) => new Date(r.at).toISOString())).toEqual([
      "2026-11-22T06:00:00.000Z",
      "2026-11-29T06:00:00.000Z",
      "2026-12-03T06:00:00.000Z",
    ]);
  });

  it("gives the right Ethiopian days and weekdays", () => {
    const schedule = reminderSchedule(RESEARCH);
    expect(schedule.map((r) => ethiopianDateAt(r.at))).toEqual([
      { year: 2019, month: 3, day: 13 },
      { year: 2019, month: 3, day: 20 },
      { year: 2019, month: 3, day: 24 },
    ]);
    // Sunday, Sunday, Thursday
    expect(schedule.map((r) => toAddis(r.at).weekday)).toEqual([0, 0, 4]);
  });

  it("uses 09:00 regardless of the program's start time", () => {
    for (const e of EVENTS) {
      for (const r of reminderSchedule(e)) {
        expect(toAddis(r.at)).toMatchObject({ hour: 9, minute: 0 });
      }
    }
  });

  it("labels the reminder time on the Ethiopian clock", () => {
    expect(REMINDER_TIME_LABEL).toBe("ከጠዋቱ 3:00");
  });
});

describe("reminderPlan", () => {
  const [r14, r7, r3] = reminderSchedule(RESEARCH);

  it("keeps all three when subscribing early", () => {
    expect(reminderPlan(RESEARCH, Date.UTC(2026, 10, 1))).toHaveLength(3);
  });

  it("leaves out reminders already due", () => {
    expect(reminderPlan(RESEARCH, Date.UTC(2026, 10, 25)).map((r) => r.offsetDays)).toEqual([7, 3]);
    expect(reminderPlan(RESEARCH, Date.UTC(2026, 11, 4)).map((r) => r.offsetDays)).toEqual([]);
  });

  it("treats a reminder due exactly now as past, and one a millisecond later as coming", () => {
    expect(reminderPlan(RESEARCH, r7.at).map((r) => r.offsetDays)).toEqual([3]);
    expect(reminderPlan(RESEARCH, r7.at - 1).map((r) => r.offsetDays)).toEqual([7, 3]);
    expect(reminderPlan(RESEARCH, r14.at - 1)).toHaveLength(3);
    expect(reminderPlan(RESEARCH, r3.at)).toEqual([]);
  });

  it("is empty once the program has started", () => {
    expect(reminderPlan(RESEARCH, RESEARCH.startsAt + 1)).toEqual([]);
  });
});
