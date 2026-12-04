import { formatEthiopianWeekdayMonthDay } from "@/lib/ethiopian-date";
import type { JubileeEvent } from "@/lib/events";
import { REMINDER_OFFSET_LABELS, REMINDER_TIME_LABEL, reminderPlan, reminderSchedule } from "@/lib/reminders";
import { START_ALL, botStartLink, eventStartPayload } from "@/lib/start-payload";
import { openTelegramLink } from "@/lib/telegram-webapp";
import shared from "./shared.module.css";
import styles from "./ReminderDialog.module.css";

/** Baked in at build time; the subscribe button stays disabled until it is set. */
const BOT_USERNAME = process.env.NEXT_PUBLIC_BOT_USERNAME;

interface Props {
  /** "all": the main "remind me" button; "event": one program's popup */
  mode: "all" | "event";
  /** The program whose reminder dates are shown (in "all" mode, the next one with a reminder ahead) */
  event: JubileeEvent;
  now: number;
  onClose: () => void;
}

/** "Remind me" dialog: when the reminders arrive, and a link that opens the Telegram bot. */
export function ReminderDialog({ mode, event, now, onClose }: Props) {
  const payload = mode === "all" ? START_ALL : eventStartPayload(event.slug);
  const link = payload ? botStartLink(BOT_USERNAME, payload) : null;
  const due = new Set(reminderPlan(event, now).map((r) => r.offsetDays));

  return (
    <div
      className={styles.rem}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.rc} role="dialog" aria-modal="true" aria-labelledby="reminder-title">
        <h3 id="reminder-title">በTelegram እናስታውስዎታለን</h3>
        <p className={`${shared.note} ${styles.intro}`}>
          {mode === "all"
            ? `ለሁሉም መርሐግብሮች ማሳሰቢያዎች በTelegram bot በኩል ${REMINDER_TIME_LABEL} ላይ ይላኩልዎታል። የሚቀጥሉት ማሳሰቢያዎች ለ«${event.title}»፦`
            : `ለ«${event.title}» ማሳሰቢያዎች በTelegram bot በኩል ${REMINDER_TIME_LABEL} ላይ ይላኩልዎታል፦`}
        </p>
        <div className={styles.rl}>
          {reminderSchedule(event).map(({ offsetDays, at }) => {
            const gone = !due.has(offsetDays);
            return (
              <div key={offsetDays} className={gone ? styles.gone : undefined}>
                <span>{REMINDER_OFFSET_LABELS[offsetDays]}</span>
                <b>
                  {formatEthiopianWeekdayMonthDay(at)}
                  {gone && " · አልፏል"}
                </b>
              </div>
            );
          })}
        </div>
        {mode === "event" && due.size === 0 && (
          <p className={`${shared.note} ${styles.after}`}>መርሐግብሩ ስለቀረበ ለዚህ መርሐግብር የሚላክ ማሳሰቢያ የለም።</p>
        )}

        {link ? (
          <a
            className={`${shared.pbtn} ${styles.link}`}
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              // Inside the Telegram Mini App, open the bot chat in Telegram itself.
              if (openTelegramLink(link)) e.preventDefault();
            }}
          >
            Telegram ላይ ይመዝገቡ
          </a>
        ) : (
          <button type="button" className={`${shared.pbtn} ${styles.disabled}`} disabled>
            Telegram ላይ ይመዝገቡ
          </button>
        )}
        <p className={`${shared.note} ${styles.after}`}>
          {link ? "Telegram ሲከፈት «START» የሚለውን ይጫኑ።" : "የTelegram bot ገና አልተዘጋጀም።"}
        </p>
        <button type="button" className={styles.ok} onClick={onClose}>
          እሺ
        </button>
      </div>
    </div>
  );
}
