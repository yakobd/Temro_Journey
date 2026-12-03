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
