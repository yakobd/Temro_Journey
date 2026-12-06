import { describe, expect, it } from "vitest";
import rawFile from "../../reference/events.json";
import {
  addisInstant,
  daysUntil,
  ethiopianDateAt,
  ethiopianTimeLabel,
  ethiopianTimeLabelFromHhmm,
  ethiopianToGregorian,
  formatEthiopianLong,
  formatEthiopianWeekdayMonthDay,
  formatGregorianShort,
  gregorianToEthiopian,
  parseIsoDate,
  toAddis,
  toEthiopianTime,
  weekdayName,
  weekdayOf,
} from "./ethiopian-date";

describe("Gregorian ↔ Ethiopian", () => {
  it("puts መስከረም 1, 2019 E.C. on 2026-09-11", () => {
    expect(gregorianToEthiopian({ year: 2026, month: 9, day: 11 })).toEqual({ year: 2019, month: 1, day: 1 });
    expect(ethiopianToGregorian({ year: 2019, month: 1, day: 1 })).toEqual({ year: 2026, month: 9, day: 11 });
  });

  it("gives every 2019 E.C. month 30 days", () => {
    // ኅዳር 1 = Meskerem 1 + 60 days
    expect(ethiopianToGregorian({ year: 2019, month: 3, day: 1 })).toEqual({ year: 2026, month: 11, day: 10 });
    expect(ethiopianToGregorian({ year: 2019, month: 9, day: 29 })).toEqual({ year: 2027, month: 6, day: 6 });
  });

  it("handles ጳጉሜ and leap years", () => {
    // 2018 E.C. is not a leap year: ጳጉሜ 5 = 2026-09-10
    expect(gregorianToEthiopian({ year: 2026, month: 9, day: 10 })).toEqual({ year: 2018, month: 13, day: 5 });
    // 2019 E.C. is a leap year (2019 % 4 === 3): ጳጉሜ 6 = 2027-09-11, then 2020 starts on 09-12
    expect(gregorianToEthiopian({ year: 2027, month: 9, day: 11 })).toEqual({ year: 2019, month: 13, day: 6 });
    expect(gregorianToEthiopian({ year: 2027, month: 9, day: 12 })).toEqual({ year: 2020, month: 1, day: 1 });
  });

  it("matches known dates", () => {
    // Genna is on 7 January: ታኅሣሥ 29 in most years, ታኅሣሥ 28 in the year after an Ethiopian leap year.
    expect(gregorianToEthiopian({ year: 2025, month: 1, day: 7 })).toEqual({ year: 2017, month: 4, day: 29 });
    expect(gregorianToEthiopian({ year: 2024, month: 1, day: 7 })).toEqual({ year: 2016, month: 4, day: 28 });
    // Timket: ጥር 11, 2017 E.C. = 2025-01-19
    expect(ethiopianToGregorian({ year: 2017, month: 5, day: 11 })).toEqual({ year: 2025, month: 1, day: 19 });
  });

  it("round-trips every day for several years", () => {
    for (let t = Date.UTC(2024, 0, 1); t <= Date.UTC(2030, 0, 1); t += 86_400_000) {
      const d = new Date(t);
      const g = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
      expect(ethiopianToGregorian(gregorianToEthiopian(g))).toEqual(g);
    }
  });
});

describe("weekdays", () => {
  it("knows 2026-12-06 is a Sunday", () => {
    expect(weekdayOf({ year: 2026, month: 12, day: 6 })).toBe(0);
    expect(weekdayName(0)).toBe("እሑድ");
  });

  it("agrees with Date for a range of days", () => {
    for (let t = Date.UTC(2026, 0, 1); t <= Date.UTC(2027, 11, 31); t += 86_400_000) {
      const d = new Date(t);
      expect(weekdayOf({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() })).toBe(d.getUTCDay());
    }
  });
});

describe("Addis Ababa time", () => {
  it("is UTC+3", () => {
    const t = addisInstant({ year: 2026, month: 12, day: 6 }, 9, 30);
    expect(new Date(t).toISOString()).toBe("2026-12-06T06:30:00.000Z");
    expect(toAddis(t)).toEqual({ year: 2026, month: 12, day: 6, weekday: 0, hour: 9, minute: 30 });
  });

  it("uses the Addis date, not UTC, near midnight", () => {
    // 22:30 UTC on 5 Dec is 01:30 on 6 Dec in Addis
    const t = Date.UTC(2026, 11, 5, 22, 30);
    expect(toAddis(t).day).toBe(6);
    expect(ethiopianDateAt(t)).toEqual({ year: 2019, month: 3, day: 27 });
  });

  it("counts days up, like the prototype", () => {
    const from = addisInstant({ year: 2026, month: 12, day: 3 }, 12);
    expect(daysUntil(addisInstant({ year: 2026, month: 12, day: 6 }, 9, 30), from)).toBe(3);
  });
});

describe("display formats", () => {
  const t = addisInstant({ year: 2026, month: 12, day: 6 }, 9, 30);

  it("formats the long Ethiopian date", () => {
    expect(formatEthiopianLong(t)).toBe("እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም");
  });

  it("formats weekday, month and day", () => {
    expect(formatEthiopianWeekdayMonthDay(t)).toBe("እሑድ ኅዳር ፳፯");
  });

  it("formats the Gregorian date like en-GB short", () => {
    expect(formatGregorianShort(t)).toBe("6 Dec 2026");
    expect(formatGregorianShort(addisInstant({ year: 2027, month: 6, day: 6 }, 9, 30))).toBe("6 Jun 2027");
  });
});

describe("Ethiopian clock", () => {
  it("uses the committee's prefix form", () => {
    expect(ethiopianTimeLabel(9, 30)).toBe("ከጠዋቱ 3:30");
    expect(ethiopianTimeLabelFromHhmm("09:30")).toBe("ከጠዋቱ 3:30");
    expect(ethiopianTimeLabel(14)).toBe("ከቀኑ 8:00");
    expect(ethiopianTimeLabel(19)).toBe("ከምሽቱ 1:00");
    expect(ethiopianTimeLabel(5)).toBe("ከሌሊቱ 11:00");
  });

  it("subtracts six hours and picks the day part", () => {
    expect(toEthiopianTime(6)).toEqual({ hour: 12, minute: 0, part: "ከጠዋቱ" });
    expect(toEthiopianTime(7)).toEqual({ hour: 1, minute: 0, part: "ከጠዋቱ" });
    expect(toEthiopianTime(11, 59)).toEqual({ hour: 5, minute: 59, part: "ከጠዋቱ" });
    expect(toEthiopianTime(12)).toEqual({ hour: 6, minute: 0, part: "ከቀኑ" });
    expect(toEthiopianTime(15, 5)).toEqual({ hour: 9, minute: 5, part: "ከቀኑ" });
    expect(toEthiopianTime(18)).toEqual({ hour: 12, minute: 0, part: "ከምሽቱ" });
    expect(toEthiopianTime(23, 30)).toEqual({ hour: 5, minute: 30, part: "ከምሽቱ" });
    expect(toEthiopianTime(0)).toEqual({ hour: 6, minute: 0, part: "ከሌሊቱ" });
    expect(toEthiopianTime(5, 59)).toEqual({ hour: 11, minute: 59, part: "ከሌሊቱ" });
  });

  it("rejects bad input", () => {
    expect(() => toEthiopianTime(24)).toThrow(RangeError);
    expect(() => toEthiopianTime(9, 60)).toThrow(RangeError);
    expect(() => ethiopianTimeLabelFromHhmm("9.30")).toThrow();
  });
});

describe("events.json dates", () => {
  const { events } = rawFile;

  it("has 15 programs (one of them cancelled)", () => {
    expect(events).toHaveLength(15);
  });

  // Programs are not all on Sundays (the Timket exhibition is on a Monday and Tuesday), so
  // each date is checked against the Ethiopian date written next to it instead.
  it.each(events.map((e) => [e.slug, e] as const))("%s: each day converts to its Ethiopian date and back", (_, e) => {
    const g = parseIsoDate(e.date);
    expect(gregorianToEthiopian(g)).toEqual({ year: e.ec.year, month: e.ec.month, day: e.ec.day });
    expect(ethiopianToGregorian(e.ec)).toEqual(g);
    if ("endDate" in e && e.endDate && "ecEnd" in e && e.ecEnd) {
      const end = parseIsoDate(e.endDate);
      expect(gregorianToEthiopian(end)).toEqual({ year: e.ecEnd.year, month: e.ecEnd.month, day: e.ecEnd.day });
      expect(ethiopianToGregorian(e.ecEnd)).toEqual(end);
    }
  });

  it("the Timket exhibition is on Monday ጥር ፲ and Tuesday ጥር ፲፩ ፳፻፲፱", () => {
    expect(weekdayOf(parseIsoDate("2027-01-18"))).toBe(1);
    expect(weekdayOf(parseIsoDate("2027-01-19"))).toBe(2);
    expect(gregorianToEthiopian(parseIsoDate("2027-01-18"))).toEqual({ year: 2019, month: 5, day: 10 });
  });
});
