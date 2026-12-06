import { describe, expect, it } from "vitest";
import { inlineCountdown, pad2, splitDuration } from "./countdown";

describe("splitDuration", () => {
  it("splits into days, hours, minutes and seconds", () => {
    const ms = ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000 + 999;
    expect(splitDuration(ms)).toEqual([2, 3, 4, 5]);
  });

  it("never goes negative", () => {
    expect(splitDuration(-5000)).toEqual([0, 0, 0, 0]);
  });

  it("pads to two digits", () => {
    expect(pad2(4)).toBe("04");
    expect(pad2(12)).toBe("12");
  });
});

describe("inlineCountdown (the compact nav card)", () => {
  it("shows days and a clock with tabular two-digit parts", () => {
    const ms = ((10 * 24 + 5) * 3600 + 6 * 60 + 29) * 1000 + 400;
    expect(inlineCountdown(ms)).toBe("10 ቀን 05:06:29");
  });

  it("drops the days on the last day", () => {
    expect(inlineCountdown((3 * 3600 + 7) * 1000)).toBe("03:00:07");
    expect(inlineCountdown(-1)).toBe("00:00:00");
  });

  it("shows placeholders until the clock is known", () => {
    expect(inlineCountdown(null)).toBe("--:--:--");
  });
});
