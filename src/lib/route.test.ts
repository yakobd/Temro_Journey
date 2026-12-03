import { describe, expect, it } from "vitest";
import { ROUTE_LENGTH, ROUTE_PATH, headingAt, labelBeside, pointAt } from "./route";

describe("route geometry", () => {
  it("builds the same path string as the prototype", () => {
    expect(ROUTE_PATH.startsWith("M820,2650C776.6666666666666,2618.3333333333335 ")).toBe(true);
    expect(ROUTE_PATH.endsWith(" 900,160")).toBe(true);
  });

  it("starts and ends at the first and last waypoints", () => {
    expect(pointAt(0)).toEqual({ x: 820, y: 2650 });
    const end = pointAt(1);
    expect(end.x).toBeCloseTo(900, 6);
    expect(end.y).toBeCloseTo(160, 6);
  });

  it("clamps fractions outside 0–1", () => {
    expect(pointAt(-1)).toEqual(pointAt(0));
    expect(pointAt(2)).toEqual(pointAt(1));
  });

  it("is a bit longer than the straight lines between waypoints", () => {
    const wp = [...ROUTE_PATH.matchAll(/(-?[\d.]+),(-?[\d.]+)(?=C|$)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(wp).toHaveLength(16);
    let straight = 0;
    for (let i = 1; i < wp.length; i++) straight += Math.hypot(wp[i][0] - wp[i - 1][0], wp[i][1] - wp[i - 1][1]);
    expect(ROUTE_LENGTH).toBeGreaterThan(straight);
    expect(ROUTE_LENGTH).toBeLessThan(straight * 1.1);
  });

  it("moves evenly along the route", () => {
    // Equal fractions give (roughly) equal straight-line steps on a smooth curve.
    let total = 0;
    let prev = pointAt(0);
    for (let i = 1; i <= 1000; i++) {
      const p = pointAt(i / 1000);
      const step = Math.hypot(p.x - prev.x, p.y - prev.y);
      expect(step).toBeLessThanOrEqual(ROUTE_LENGTH / 1000 + 1e-6);
      total += step;
      prev = p;
    }
    expect(total).toBeCloseTo(ROUTE_LENGTH, 0);
  });

  it("heads up the map at the start (towards the upper left)", () => {
    const h = headingAt(0);
    expect(h).toBeLessThan(0);
    expect(h).toBeGreaterThan(-Math.PI / 2);
  });

  it("keeps side labels inside the world", () => {
    for (let f = 0; f <= 1; f += 0.05) {
      const l = labelBeside(f, "x");
      expect(l.x).toBeGreaterThan(0);
      expect(l.x).toBeLessThan(1600);
    }
  });
});
