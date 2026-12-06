import { describe, expect, it } from "vitest";
import { addisInstant } from "./ethiopian-date";
import {
  TIME_TBA,
  VENUE_TBA,
  eventDateGregorian,
  eventDateLong,
  eventDatePin,
  eventDateShort,
  eventDateWeekday,
  eventTimeText,
  eventVenueText,
} from "./event-display";

const AT_0930 = Date.UTC(2026, 11, 6, 6, 30);

describe("eventTimeText", () => {
  it("shows the placeholder until the time is confirmed", () => {
    expect(eventTimeText({ startTimeConfirmed: false, timeLabel: "ከጠዋቱ 3:30 ጀምሮ", startsAt: AT_0930 })).toBe(TIME_TBA);
    expect(TIME_TBA).toBe("ሰዓቱ በቅርቡ ይገለጻል");
  });

  it("prefers the stored wording", () => {
    expect(eventTimeText({ startTimeConfirmed: true, timeLabel: "ከጠዋቱ 3:30 ጀምሮ", startsAt: AT_0930 })).toBe("ከጠዋቱ 3:30 ጀምሮ");
  });

  it("falls back to the Ethiopian clock time of startsAt", () => {
    expect(eventTimeText({ startTimeConfirmed: true, timeLabel: null, startsAt: AT_0930 })).toBe("ከጠዋቱ 3:30");
  });
});

describe("eventVenueText", () => {
  it("shows the venue or the placeholder", () => {
    expect(eventVenueText({ venue: "አዳራሽ" })).toBe("አዳራሽ");
    expect(eventVenueText({ venue: null })).toBe(VENUE_TBA);
    expect(VENUE_TBA).toBe("ቦታው በቅርቡ ይገለጻል");
  });
});

describe("program dates", () => {
  const at = (year: number, month: number, day: number) => addisInstant({ year, month, day }, 9, 30);
  const ONE_DAY = { startsAt: at(2026, 12, 6), endDate: null };
  const TIMKET = { startsAt: at(2027, 1, 18), endDate: { year: 2027, month: 1, day: 19 } };

  it("one day: as before", () => {
    expect(eventDateLong(ONE_DAY)).toBe("እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም");
    expect(eventDateWeekday(ONE_DAY)).toBe("እሑድ ኅዳር ፳፯");
    expect(eventDateShort(ONE_DAY)).toBe("ኅዳር ፳፯");
    expect(eventDateGregorian(ONE_DAY)).toBe("6 Dec 2026");
    expect(eventDatePin(ONE_DAY)).toBe("እሑድ ኅዳር ፳፯");
  });

  it("two days: both days with their weekdays, joined by እና", () => {
    expect(eventDateLong(TIMKET)).toBe("ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩ ቀን ፳፻፲፱ ዓ.ም");
    expect(eventDateWeekday(TIMKET)).toBe("ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩");
  });

  it("two days, where space is tight: the compact form", () => {
    expect(eventDateShort(TIMKET)).toBe("ጥር ፲–፲፩");
    expect(eventDatePin(TIMKET)).toBe("ጥር ፲–፲፩");
    expect(eventDateGregorian(TIMKET)).toBe("18–19 Jan 2027");
  });

  it("across the end of an Ethiopian month", () => {
    // ጥር ፴ = Sunday 2027-02-07, የካቲት ፩ = Monday 2027-02-08
    const e = { startsAt: at(2027, 2, 7), endDate: { year: 2027, month: 2, day: 8 } };
    expect(eventDateShort(e)).toBe("ጥር ፴–የካቲት ፩");
    expect(eventDateLong(e)).toBe("እሑድ ጥር ፴ እና ሰኞ የካቲት ፩ ቀን ፳፻፲፱ ዓ.ም");
  });

  it("across a Gregorian month and year", () => {
    expect(eventDateGregorian({ startsAt: at(2027, 1, 31), endDate: { year: 2027, month: 2, day: 1 } })).toBe("31 Jan–1 Feb 2027");
    expect(eventDateGregorian({ startsAt: at(2026, 12, 31), endDate: { year: 2027, month: 1, day: 1 } })).toBe("31 Dec 2026–1 Jan 2027");
  });

  it("three days or more: from … to …", () => {
    const e = { startsAt: at(2027, 1, 18), endDate: { year: 2027, month: 1, day: 20 } };
    expect(eventDateLong(e)).toBe("ከሰኞ ጥር ፲ እስከ ረቡዕ ጥር ፲፪ ቀን ፳፻፲፱ ዓ.ም");
    expect(eventDateShort(e)).toBe("ጥር ፲–፲፪");
  });
});
