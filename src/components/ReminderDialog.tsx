import { formatGregorianShort } from "@/lib/ethiopian-date";
import type { JubileeEvent } from "@/lib/events";
import shared from "./shared.module.css";
import styles from "./ReminderDialog.module.css";

const DAY_MS = 86_400_000;

/** Reminder offsets: 14, 7 and 3 days before each program. */
const OFFSETS = [
  { days: 14, label: "ከ፪ ሳምንት በፊት" },
  { days: 7, label: "ከ፩ ሳምንት በፊት" },
  { days: 3, label: "ከ፫ ቀን በፊት" },
] as const;

interface Props {
  event: JubileeEvent;
  now: number;
  onClose: () => void;
}

/**
 * "Remind me" dialog. Placeholder until milestone 4: shows when the Telegram
 * reminders would arrive; the subscribe button is disabled.
 */
export function ReminderDialog({ event, now, onClose }: Props) {
  return (
    <div
      className={styles.rem}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.rc} role="dialog" aria-modal="true" aria-labelledby="reminder-title">
        <h3 id="reminder-title">በTelegram እናስታውስዎታለን</h3>
        <p className={`${shared.note} ${styles.intro}`}>ለ«{event.title}» ማሳሰቢያዎች በTelegram bot በኩል ይላኩልዎታል፦</p>
        <div className={styles.rl}>
          {OFFSETS.map(({ days, label }) => {
            const at = event.startsAt - days * DAY_MS;
            const gone = at < now;
            return (
              <div key={days} className={gone ? styles.gone : undefined}>
                <span>{label}</span>
                <b>
                  {formatGregorianShort(at)}
                  {gone && " · አልፏል"}
                </b>
              </div>
            );
          })}
        </div>
        {/* TODO(milestone 4): deep link to the Telegram bot (username still an open question). */}
        <button type="button" className={`${shared.pbtn} ${styles.disabled}`} disabled>
          Telegram ላይ ይመዝገቡ
        </button>
        <p className={`${shared.note} ${styles.after}`}>Prototype ነው፤ botኡ በሚቀጥለው ደረጃ ይገናኛል።</p>
        <button type="button" className={styles.ok} onClick={onClose}>
          እሺ
        </button>
      </div>
    </div>
  );
}
