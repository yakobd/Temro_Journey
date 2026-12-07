import { describe, expect, it } from "vitest";
import { changeKinds, changeNotice } from "./change-notice";
import { addisInstant } from "./ethiopian-date";
import { EVENT_SEEDS } from "./events-json";

// ያሬዳዊ ዜማ: እሑድ ታኅሣሥ ፲፩ (2026-12-20), time and venue not confirmed yet.
const ZEMA = { ...EVENT_SEEDS.find((e) => e.slug === "yaredawi-zema")!, published: true };
const NOW = addisInstant({ year: 2026, month: 12, day: 6 }, 12, 0);
const at = (day: number, hour: number, minute = 0) => new Date(addisInstant({ year: 2026, month: 12, day }, hour, minute));

/** House style: no English words, committee spelling. */
function expectHouseStyle(text: string) {
  expect(text).not.toMatch(/[A-Za-z]/);
  for (const wrong of ["መርኃግብር", "እሁድ", "ህዳር"]) expect(text).not.toContain(wrong);
}

describe("what changed", () => {
  it("nothing that matters: no notice", () => {
    expect(changeKinds(ZEMA, { ...ZEMA, topic: "አዲስ ርዕስ", intro: "ሌላ" })).toEqual([]);
    expect(changeNotice(ZEMA, { ...ZEMA, topic: "አዲስ ርዕስ" }, NOW)).toBeNull();
  });

  it("time confirmed", () => {
    const after = { ...ZEMA, startTimeConfirmed: true, startsAt: at(20, 9, 30) };
    const n = changeNotice(ZEMA, after, NOW)!;
    expect(n.kinds).toEqual(["timeConfirmed"]);
    expect(n.button).toBe("event");
    expect(n.text).toContain("ሰዓቱ ተረጋግጧል፦ ከጠዋቱ 3:30");
    expect(n.text.split("\n")[0]).toBe(ZEMA.title);
    expect(n.text).toContain("ቀን፦ እሑድ ታኅሣሥ ፲፩ ቀን ፳፻፲፱ ዓ.ም");
    expectHouseStyle(n.text);
  });

  it("time changed after it was confirmed, and unconfirmed again", () => {
    const confirmed = { ...ZEMA, startTimeConfirmed: true, startsAt: at(20, 9, 30) };
    expect(changeKinds(confirmed, { ...confirmed, startsAt: at(20, 14, 0) })).toEqual(["timeChanged"]);
    expect(changeNotice(confirmed, { ...confirmed, startsAt: at(20, 14, 0) }, NOW)!.text).toContain("ሰዓቱ ተቀይሯል፦ ከቀኑ 8:00");
    expect(changeKinds(confirmed, { ...confirmed, startTimeConfirmed: false })).toEqual(["timeUnconfirmed"]);
  });

  it("a placeholder time moving is not news while it is unconfirmed", () => {
    expect(changeKinds(ZEMA, { ...ZEMA, startsAt: at(20, 14, 0) })).toEqual([]);
  });

  it("venue confirmed, changed, removed", () => {
    const withVenue = { ...ZEMA, venue: "የሰንበት ትምህርት ቤቱ አዳራሽ" };
    expect(changeKinds(ZEMA, withVenue)).toEqual(["venueConfirmed"]);
    const moved = changeNotice(withVenue, { ...withVenue, venue: "የገዳሙ ቅጥር ግቢ" }, NOW)!;
    expect(moved.kinds).toEqual(["venueChanged"]);
    expect(moved.text).toContain("ቦታው ተቀይሯል፦ የገዳሙ ቅጥር ግቢ");
    expect(moved.text).toContain("ቦታ፦ የገዳሙ ቅጥር ግቢ");
    expectHouseStyle(moved.text);
    expect(changeKinds(withVenue, { ...withVenue, venue: "  " })).toEqual(["venueRemoved"]);
    // Whitespace alone is no change.
    expect(changeKinds(withVenue, { ...withVenue, venue: " የሰንበት ትምህርት ቤቱ አዳራሽ " })).toEqual([]);
  });

  it("date moved", () => {
    const n = changeNotice(ZEMA, { ...ZEMA, startsAt: at(27, 9, 30) }, NOW)!;
    expect(n.kinds).toEqual(["dateMoved"]);
    expect(n.text).toContain("ቀኑ ተቀይሯል፦ እሑድ ታኅሣሥ ፲፰ ቀን ፳፻፲፱ ዓ.ም");
  });

  it("several changes, in a fixed order", () => {
    const after = { ...ZEMA, startsAt: at(27, 9, 30), startTimeConfirmed: true, venue: "አዳራሹ" };
    expect(changeKinds(ZEMA, after)).toEqual(["dateMoved", "timeConfirmed", "venueConfirmed"]);
  });

  it("cancelled: a short message with the map button (its page is gone)", () => {
    const n = changeNotice(ZEMA, { ...ZEMA, published: false }, NOW)!;
    expect(n.kinds).toEqual(["cancelled"]);
    expect(n.button).toBe("map");
    expect(n.text).toBe(`${ZEMA.title} እንደማይካሄድ በአክብሮት እናሳውቃለን።`);
    expectHouseStyle(n.text);
  });

  it("brought back", () => {
    const n = changeNotice({ ...ZEMA, published: false }, ZEMA, NOW)!;
    expect(n.kinds).toEqual(["restored"]);
    expect(n.text).toContain("መርሐግብሩ በድጋሚ ይካሄዳል።");
  });

  it("editing an unpublished program says nothing", () => {
    const hidden = { ...ZEMA, published: false };
    expect(changeNotice(hidden, { ...hidden, venue: "አዳራሹ" }, NOW)).toBeNull();
  });

  it("a live link added: offered before and during the program, until it ends", () => {
    const live = "https://www.youtube.com/live/abc";
    const n = changeNotice(ZEMA, { ...ZEMA, liveUrl: live }, NOW)!;
    expect(n.kinds).toEqual(["liveAdded"]);
    expect(n.text).toContain(`በቀጥታ ይከታተሉ፦ ${live}`);
    expect(n.button).toBe("event");
    expectHouseStyle(n.text.replace(live, ""));
    const during = addisInstant({ year: 2026, month: 12, day: 20 }, 10, 0);
    expect(changeNotice(ZEMA, { ...ZEMA, liveUrl: live, venue: "አዳራሹ" }, during)!.kinds).toEqual(["liveAdded"]);
    expect(changeKinds({ ...ZEMA, liveUrl: live }, { ...ZEMA, liveUrl: "https://youtu.be/other" })).toEqual(["liveChanged"]);
    expect(changeKinds({ ...ZEMA, liveUrl: live }, { ...ZEMA, liveUrl: null })).toEqual([]);
    expect(changeKinds(ZEMA, { ...ZEMA, recordingUrl: "https://youtu.be/rec" })).toEqual([]);
    const after = addisInstant({ year: 2026, month: 12, day: 21 }, 9, 0);
    expect(changeNotice(ZEMA, { ...ZEMA, liveUrl: live }, after)).toBeNull();
  });

  it("a program that is over: no notice", () => {
    const later = addisInstant({ year: 2026, month: 12, day: 21 }, 9, 0);
    expect(changeNotice(ZEMA, { ...ZEMA, venue: "አዳራሹ" }, later)).toBeNull();
  });
});
