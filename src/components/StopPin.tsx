import { memo, type Ref } from "react";
import { gz } from "@/lib/geez";
import { formatEthiopianWeekdayMonthDay } from "@/lib/ethiopian-date";
import type { EventStatus, JubileeEvent } from "@/lib/events";
import { CrossIcon } from "./icons";
import styles from "./StopPin.module.css";

export function pinStatusText(status: EventStatus, daysLeft: number): string {
  switch (status) {
    case "past":
      return "✓ ተጠናቋል";
    case "live":
      return "ዛሬ እየተካሄደ";
    case "next":
      return "ቀጣይ መዳረሻ";
    default:
      return `በ${daysLeft} ቀን`;
  }
}

interface Props {
  event: JubileeEvent;
  status: EventStatus;
  /** Whole days until the event (only shown for upcoming stops). */
  daysLeft: number;
  /** Bring this pin above the others (its popup is open). */
  raised: boolean;
  onSelect: (slug: string) => void;
  ref?: Ref<HTMLButtonElement>;
}

function StopPinBase({ event, status, daysLeft, raised, onSelect, ref }: Props) {
  // A live stop looks like the next stop, as in the prototype.
  const look = status === "live" ? styles.next : status === "upcoming" ? "" : styles[status];
  const className = [styles.pin, look, event.isFinale ? styles.end : ""].filter(Boolean).join(" ");

  return (
    <button
      ref={ref}
      type="button"
      className={className}
      data-pin=""
      aria-label={event.title}
      style={raised ? { zIndex: 5 } : undefined}
      onClick={() => onSelect(event.slug)}
    >
      <span className={styles.hd}>
        <b>{event.isFinale ? <CrossIcon /> : gz(event.order)}</b>
      </span>
      <span className={styles.ch}>
        <b>{event.shortTitle}</b>
        <i>{formatEthiopianWeekdayMonthDay(event.startsAt)}</i>
        <em>{pinStatusText(status, daysLeft)}</em>
      </span>
    </button>
  );
}

export const StopPin = memo(StopPinBase);
