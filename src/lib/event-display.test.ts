import { describe, expect, it } from "vitest";
import { TIME_TBA, VENUE_TBA, eventTimeText, eventVenueText } from "./event-display";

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
