import type { Ref } from "react";
import { formatEthiopianLong, formatGregorianShort } from "@/lib/ethiopian-date";
import type { JubileeEvent } from "@/lib/events";
import { gz } from "@/lib/geez";
import { Countdown } from "./Countdown";
import { TurnIcon } from "./icons";
import styles from "./NavCard.module.css";

interface Props {
  /** The next (or live) event; undefined once the journey is over. */
  next: JubileeEvent | undefined;
  /** Null until the client clock is known. */
  now: number | null;
  ref?: Ref<HTMLElement>;
}

/** Top card: where the journey is heading, and a live countdown. */
export function NavCard({ next, now, ref }: Props) {
  let label = "ቀጣይ መዳረሻ";
  let name = " ";
  let detail = " ";
  let countdown: number | null | undefined = null; // undefined hides the countdown

  if (now !== null) {
    if (!next) {
      label = "ጉዞው ተጠናቋል";
      name = "እንኳን ለ80ኛ ዓመት በዓል አደረሳችሁ";
      detail = "ምስካየ ኅዙናን መድኃኔዓለም ገዳም";
      countdown = undefined;
    } else {
      const live = now >= next.startsAt;
      label = live ? "አሁን እየተካሄደ ነው" : `ቀጣይ መዳረሻ · ማረፊያ ${gz(next.order)}`;
      name = next.title;
      detail = `${formatEthiopianLong(next.startsAt)} · ${formatGregorianShort(next.startsAt)}`;
      countdown = live ? 0 : next.startsAt - now;
    }
  }

  return (
    <header ref={ref} className={styles.nav}>
      <div className={styles.nt}>
        <div className={styles.turn}>
          <TurnIcon />
        </div>
        <div aria-live="polite">
          <div className={styles.nl}>{label}</div>
          <div className={styles.nn}>{name}</div>
          <div className={styles.nd}>{detail}</div>
        </div>
      </div>
      {countdown !== undefined && <Countdown ms={countdown} className={styles.cd} />}
    </header>
  );
}
