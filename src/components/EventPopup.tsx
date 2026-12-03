import Image from "next/image";
import { daysUntil, formatEthiopianLong, formatGregorianShort } from "@/lib/ethiopian-date";
import type { EventStatus, JubileeEvent } from "@/lib/events";
import { gz } from "@/lib/geez";
import { Countdown } from "./Countdown";
import { CalendarIcon, ClockIcon, PlaceIcon } from "./icons";
import shared from "./shared.module.css";
import styles from "./EventPopup.module.css";

// TODO(open question): times and venues are only confirmed for program 2. Until then the
// prototype's wording is kept: "time to be announced", and the monastery as the venue.
const TIME_TBA = "ሰዓቱ በቅርቡ ይገለጻል";
const DEFAULT_VENUE = "ምስካየ ኅዙናን መድኃኔዓለም ገዳም";

interface Props {
  event: JubileeEvent;
  total: number;
  status: EventStatus;
  now: number;
  onClose: () => void;
  onRemind: (slug: string) => void;
}

function StatusChip({ status, daysLeft }: { status: EventStatus; daysLeft: number }) {
  switch (status) {
    case "past":
      return <span className={styles.chip}>✓ ተጠናቋል</span>;
    case "live":
      return <span className={`${styles.chip} ${styles.next}`}>ዛሬ እየተካሄደ ነው</span>;
    case "next":
      return <span className={`${styles.chip} ${styles.next}`}>ቀጣይ መዳረሻ</span>;
    default:
      return <span className={`${styles.chip} ${styles.up}`}>በ{daysLeft} ቀን ውስጥ</span>;
  }
}

/** Details for one stop, opened from a pin or the program list. */
export function EventPopup({ event: e, total, status, now, onClose, onRemind }: Props) {
  const ahead = status === "next" || status === "upcoming";

  return (
    <aside className={styles.pop} aria-label={e.title}>
      <div className={styles.ph}>
        <Image src="/images/meskaye-hizunan-church.jpg" alt="" fill sizes="(min-width: 900px) 400px, 100vw" loading="eager" />
        <span className={styles.stp}>
          ማረፊያ {gz(e.order)} ከ{gz(total)}
        </span>
        <button type="button" className={styles.x} aria-label="ዝጋ" onClick={onClose}>
          ×
        </button>
      </div>

      <div className={styles.pb}>
        <StatusChip status={status} daysLeft={daysUntil(e.startsAt, now)} />
        <h2 className={styles.pt}>{e.title}</h2>

        {e.parts.length > 0 && (
          <p className={styles.sub}>
            {e.parts.map((part, i) => (
              <span key={part}>
                {i > 0 && <br />}
                {part}
              </span>
            ))}
          </p>
        )}

        {e.topic && (
          <p className={`${styles.sub} ${styles.topic}`}>
            <b>ርዕስ፦</b> {e.topic}
            {e.topicSubtitle && `፤ ${e.topicSubtitle}`}
          </p>
        )}

        {e.speaker && (
          <div className={styles.spk}>
            {e.speaker.photo && <Image src={e.speaker.photo} alt="" width={76} height={76} />}
            <div>
              <small>በ{e.speaker.title}</small>
              <b>{e.speaker.name}</b>
            </div>
          </div>
        )}

        <div className={styles.rows}>
          <div className={styles.row}>
            <span className={styles.ic}>
              <CalendarIcon />
            </span>
            <div>
              <small>ቀን</small>
              <b>{formatEthiopianLong(e.startsAt)}</b>
              <small>{formatGregorianShort(e.startsAt)}</small>
            </div>
          </div>
          <div className={styles.row}>
            <span className={styles.ic}>
              <ClockIcon />
            </span>
            <div>
              <small>ሰዓት</small>
              <b>{e.startTimeConfirmed && e.timeLabel ? e.timeLabel : TIME_TBA}</b>
            </div>
          </div>
          <div className={styles.row}>
            <span className={styles.ic}>
              <PlaceIcon />
            </span>
            <div>
              <small>ቦታ</small>
              <b>{e.venue ?? DEFAULT_VENUE}</b>
            </div>
          </div>
        </div>

        {ahead && (
          <>
            <div className={shared.note}>ለመርሐግብሩ የቀረው ጊዜ</div>
            <Countdown ms={e.startsAt - now} className={styles.pcd} />
            <button type="button" className={shared.pbtn} onClick={() => onRemind(e.slug)}>
              ለዚህ መርሐግብር አስታውሰኝ
            </button>
          </>
        )}
        {status === "past" && <p className={shared.note}>ይህ መርሐግብር ተጠናቋል። ፎቶዎችና ማጠቃለያዎች እዚህ ይጨመራሉ።</p>}

        {!e.topic && !e.isFinale && <p className={`${shared.note} ${styles.more}`}>ዝርዝር መረጃ ሲደርስ እዚህ ይገለጻል።</p>}
      </div>
    </aside>
  );
}
