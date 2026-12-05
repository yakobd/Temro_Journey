import { ethiopianDateAt, formatEthiopianMonthDay, formatGregorianShort } from "@/lib/ethiopian-date";
import styles from "./DemoDateSlider.module.css";

/**
 * Only rendered when NEXT_PUBLIC_DEMO_MODE=true in development (`next dev`).
 * Never in a production build, whatever the flag says: `next build` sets
 * NODE_ENV to "production" and inlines both values, so this is the constant
 * `false` there and the slider is left out of the bundle altogether.
 */
export const DEMO_MODE = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEMO_MODE === "true";

interface Props {
  /** Days added to the real date. */
  days: number;
  /** The simulated current time; null until the client clock is known. */
  now: number | null;
  onChange: (days: number) => void;
  /** Slider released. */
  onCommit: () => void;
}

/** Try the map on another date (for demos and committee review). */
export function DemoDateSlider({ days, now, onChange, onCommit }: Props) {
  return (
    <details className={styles.demo}>
      <summary>ቀኑን ቀይሮ መሞከሪያ (ለdemo ብቻ)</summary>
      <input
        type="range"
        min={-12}
        max={190}
        step={1}
        value={days}
        aria-label="የሙከራ ቀን"
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
      />
      <div>
        {now !== null &&
          `የሙከራ ቀን፦ ዛሬ ${formatEthiopianMonthDay(ethiopianDateAt(now))} (${formatGregorianShort(now)})${days ? "" : " · እውነተኛው ቀን"}`}
      </div>
    </details>
  );
}
