import { describe, expect, it } from "vitest";
import { EVENT_SEEDS } from "./events-json";
import { ALL_ACCENTS, PROGRAMS_WITH_LOOKS, programLook } from "./program-look";

/** WCAG relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const contrastWithWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);

describe("programLook", () => {
  it("gives every program in events.json its own look", () => {
    for (const e of EVENT_SEEDS) expect(PROGRAMS_WITH_LOOKS).toContain(e.slug);
    const published = EVENT_SEEDS.filter((e) => e.published !== false);
    expect(new Set(published.map((e) => programLook(e.slug).accent)).size).toBe(published.length);
    expect(new Set(published.map((e) => programLook(e.slug).art)).size).toBe(published.length);
  });

  it("keeps white text readable on every accent (WCAG AA)", () => {
    for (const accent of ALL_ACCENTS) expect(contrastWithWhite(accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("gives a program added later a stable colour and the church", () => {
    const look = programLook("new-program");
    expect(look.art).toBe("church");
    expect(programLook("new-program")).toEqual(look);
    expect(ALL_ACCENTS).toContain(look.accent);
  });
});
