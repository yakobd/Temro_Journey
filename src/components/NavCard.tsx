import type { Ref } from "react";
import { inlineCountdown } from "@/lib/countdown";
import { eventDateGregorian, eventDateLong } from "@/lib/event-display";
import type { JubileeEvent } from "@/lib/events";
import { gz } from "@/lib/geez";
import { Countdown } from "./Countdown";
import { ChevronIcon, TurnIcon } from "./icons";
import styles from "./NavCard.module.css";

interface Props {
  /** The next (or live) event; undefined once the journey is over. */
  next: JubileeEvent | undefined;
  /** Null until the client clock is known. */
  now: number | null;
  /** Compact (one row, the default) or the full card with the date line and countdown boxes. */
  expanded: boolean;
  onToggle: () => void;
  ref?: Ref<HTMLElement>;
}

/**
 * Top card: where the journey is heading, and a live countdown. Compact by default so the
 * map stays the hero; tapping it shows the full card (date line, four countdown boxes).
 */
export function NavCard({ next, now, expanded, onToggle, ref }: Props) {
  let label = "ቀጣይ መዳረሻ";
  let name = " ";
  let detail = " ";
  let countdown: number | null | undefined = null; // undefined hides the countdown
  let live = false;

  if (now !== null) {
    if (!next) {
      label = "ጉዞው ተጠናቋል";
      name = "እንኳን ለ80ኛ ዓመት በዓል አደረሳችሁ";
      detail = "ምስካየ ኅዙናን መድኃኔዓለም ገዳም";
      countdown = undefined;
    } else {
      live = now >= next.startsAt;
      label = live ? "አሁን እየተካሄደ ነው" : `ቀጣይ መዳረሻ · ማረፊያ ${gz(next.order)}`;
      name = next.title;
      detail = `${eventDateLong(next)} · ${eventDateGregorian(next)}`;
      countdown = live ? 0 : next.startsAt - now;
    }
  }

  return (
    <header ref={ref} className={styles.nav} data-expanded={expanded ? "" : undefined}>
      <button type="button" className={styles.toggle} aria-expanded={expanded} onClick={onToggle}>
        {expanded ? (
          <>
            <span className={styles.nt}>
              <span className={styles.turn}>
                <TurnIcon />
              </span>
              <span className={styles.text} aria-live="polite">
                <span className={styles.nl}>{label}</span>
                <span className={styles.nn}>{name}</span>
                <span className={styles.nd}>{detail}</span>
              </span>
              <ChevronIcon className={styles.chev} />
            </span>
            {countdown !== undefined && <Countdown ms={countdown} className={styles.cd} as="span" />}
          </>
        ) : (
          <span className={styles.row}>
            <span className={styles.turnSmall}>
              <TurnIcon />
            </span>
            <span className={styles.text} aria-live="polite">
              <span className={styles.line}>
                <span className={styles.nl}>{label}</span>
                {/* While live the label says it; the countdown would only show zeros. */}
                {countdown !== undefined && !live && (
                  <span className={styles.inline} role="timer">
                    {inlineCountdown(countdown)}
                  </span>
                )}
              </span>
              <span className={styles.line}>
                <span className={styles.title}>{name}</span>
                <ChevronIcon className={styles.chev} />
              </span>
            </span>
          </span>
        )}
      </button>
    </header>
  );
}
