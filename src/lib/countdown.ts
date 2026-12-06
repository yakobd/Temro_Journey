/** Split a duration into [days, hours, minutes, seconds]; negative durations count as zero. */
export function splitDuration(ms: number): [number, number, number, number] {
  const t = Math.max(0, ms);
  return [
    Math.floor(t / 86_400_000),
    Math.floor(t / 3_600_000) % 24,
    Math.floor(t / 60_000) % 60,
    Math.floor(t / 1000) % 60,
  ];
}

export const pad2 = (n: number): string => String(n).padStart(2, "0");

/**
 * The compact nav card's one-line countdown: "10 ቀን 05:06:29", or "05:06:29" on the last day.
 * Null (the client clock not known yet) gives placeholders.
 */
export function inlineCountdown(ms: number | null): string {
  if (ms === null) return "--:--:--";
  const [d, h, m, s] = splitDuration(ms);
  const clock = `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  return d > 0 ? `${d} ቀን ${clock}` : clock;
}
