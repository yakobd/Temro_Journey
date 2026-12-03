/**
 * Ge'ez (Ethiopic) numerals.
 *
 * Ge'ez has no zero and no place value. Numbers are written in groups of two
 * decimal digits, each group made of a tens glyph (፲ … ፺) and a units glyph
 * (፩ … ፱), joined by ፻ (hundred) and ፼ (ten thousand) markers:
 *
 *   13   → ፲፫
 *   100  → ፻          (a lone 1 before ፻ or ፼ is not written)
 *   2019 → ፳፻፲፱
 *   10000 → ፼
 */

const ONES = ["", "፩", "፪", "፫", "፬", "፭", "፮", "፯", "፰", "፱"] as const;
const TENS = ["", "፲", "፳", "፴", "፵", "፶", "፷", "፸", "፹", "፺"] as const;
const HUNDRED = "፻";
const TEN_THOUSAND = "፼";

/** Two-digit group (0–99) as Ge'ez glyphs; 0 gives an empty string. */
function pair(n: number): string {
  return TENS[Math.floor(n / 10)] + ONES[n % 10];
}

/** Convert a positive integer to Ge'ez numerals. Throws for 0, negatives and fractions. */
export function toGeez(n: number): string {
  if (!Number.isInteger(n) || n < 1) {
    throw new RangeError(`Ge'ez numerals need a positive integer, got ${n}`);
  }

  // Split into two-digit groups, least significant first.
  const groups: number[] = [];
  for (let rest = n; rest > 0; rest = Math.floor(rest / 100)) groups.push(rest % 100);

  let out = "";
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    // Odd positions are followed by ፻, even positions above 0 by ፼.
    const marker = i === 0 ? "" : i % 2 === 1 ? HUNDRED : TEN_THOUSAND;
    if (g === 0) {
      // An empty ፼ group still needs its marker when higher groups exist (e.g. 1,000,000).
      if (marker === TEN_THOUSAND && out !== "") out += marker;
      continue;
    }
    out += (g === 1 && marker !== "" ? "" : pair(g)) + marker;
  }
  return out;
}

/** Short alias, matching the prototype's `gz()` helper. */
export const gz = toGeez;
