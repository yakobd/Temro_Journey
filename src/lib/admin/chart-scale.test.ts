import { describe, expect, it } from "vitest";
import { addisInstant } from "../ethiopian-date";
import { lastDays, niceMax, percentages, ticks } from "./chart-scale";

describe("niceMax and ticks", () => {
  it.each([
    [0, 1],
    [-3, 1],
    [1, 1],
    [3, 5],
    [7, 10],
    [12, 20],
    [20, 20],
    [21, 50],
    [180, 200],
    [999, 1000],
  ])("%d → %d", (max, top) => {
    expect(niceMax(max)).toBe(top);
  });

  it("puts a middle tick only on whole numbers", () => {
    expect(ticks(20)).toEqual([0, 10, 20]);
    expect(ticks(5)).toEqual([0, 5]);
    expect(ticks(1)).toEqual([0, 1]);
  });
});

describe("lastDays", () => {
  it("gives the last n Addis days, oldest first, ending today", () => {
    const now = addisInstant({ year: 2026, month: 12, day: 7 }, 1, 30); // early morning in Addis, still the 6th in UTC
    const days = lastDays(now, 30);
    expect(days).toHaveLength(30);
    expect(days[29].key).toBe("2026-12-07");
    expect(days[0].key).toBe("2026-11-08");
    expect(days[29].noon).toBe(addisInstant({ year: 2026, month: 12, day: 7 }, 12, 0));
    expect(new Set(days.map((d) => d.key)).size).toBe(30);
  });
});

describe("percentages", () => {
  it("always adds up to 100", () => {
    expect(percentages([1, 2])).toEqual([33, 67]);
    expect(percentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentages([5, 0])).toEqual([100, 0]);
    expect(percentages([0, 0])).toEqual([0, 0]);
    const p = percentages([123, 456, 789]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100);
  });
});
