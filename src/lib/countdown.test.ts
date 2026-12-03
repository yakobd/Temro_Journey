import { describe, expect, it } from "vitest";
import { pad2, splitDuration } from "./countdown";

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
