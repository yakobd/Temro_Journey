import { memo, type Ref } from "react";
import { gz } from "@/lib/geez";
import { eventDatePin } from "@/lib/event-display";
import type { EventStatus, JubileeEvent } from "@/lib/events";
import { CameraIcon, CrossIcon } from "./icons";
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
  // A completed stop with a gallery: a small photo badge on its head.
  const photos = status === "past" && event.photoCount > 0;

  return (
    <button
      ref={ref}
      type="button"
      className={className}
      data-pin=""
      aria-label={photos ? `${event.title} · ፎቶዎች አሉ` : event.title}
      style={raised ? { zIndex: 5 } : undefined}
      onClick={() => onSelect(event.slug)}
    >
      <span className={styles.hd}>
        <b>{event.isFinale ? <CrossIcon /> : gz(event.order)}</b>
      </span>
      {photos && (
        <span className={styles.photoBadge} aria-hidden="true">
          <CameraIcon />
        </span>
      )}
      <span className={styles.ch}>
        <b>{event.shortTitle}</b>
        <i>{eventDatePin(event)}</i>
        <em>{pinStatusText(status, daysLeft)}</em>
      </span>
    </button>
  );
}

export const StopPin = memo(StopPinBase);
