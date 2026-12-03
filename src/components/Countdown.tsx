import { pad2, splitDuration } from "@/lib/countdown";

const UNITS = ["ቀን", "ሰዓት", "ደቂቃ", "ሰከንድ"] as const;

interface Props {
  /** Time left in ms; null shows placeholders (before the client clock is known). */
  ms: number | null;
  /** Grid class from the parent's CSS module (the nav card and popup style it differently). */
  className: string;
}

/** Four boxes: days, hours, minutes, seconds. */
export function Countdown({ ms, className }: Props) {
  const parts = ms === null ? null : splitDuration(ms);
  const values = parts ? [String(parts[0]), pad2(parts[1]), pad2(parts[2]), pad2(parts[3])] : ["–", "–", "–", "–"];
  return (
    <div className={className} role="timer">
      {UNITS.map((unit, i) => (
        <div key={unit}>
          <b>{values[i]}</b>
          <span>{unit}</span>
        </div>
      ))}
    </div>
  );
}
