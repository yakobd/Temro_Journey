/** Small pure helpers for the numbers page's charts. */

import { addisInstant } from "../ethiopian-date";
import { addisDayKey } from "../visits";

/** The top of a value axis: the next "nice" number (1, 2 or 5 × 10ⁿ) at or above the largest value; at least 1. */
export function niceMax(max: number): number {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

/** Three ticks: 0, half, top (the half only when it is a whole number). */
export function ticks(top: number): number[] {
  return top % 2 === 0 ? [0, top / 2, top] : [0, top];
}

/** The last `n` Addis days, oldest first, as "YYYY-MM-DD" keys, with noon of each day (for labels). */
export function lastDays(now: number, n: number): { key: string; noon: number }[] {
  const days: { key: string; noon: number }[] = [];
  const [y, m, d] = addisDayKey(now).split("-").map(Number);
  const todayNoon = addisInstant({ year: y, month: m, day: d }, 12);
  for (let i = n - 1; i >= 0; i--) {
    const noon = todayNoon - i * 86_400_000;
    days.push({ key: addisDayKey(noon), noon });
  }
  return days;
}

/** Shares that add up to 100 (largest remainder), for a two- or more-part figure. */
export function percentages(values: readonly number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i]++;
    left--;
  }
  return floors;
}
