import Image from "next/image";
import Link from "next/link";
import { daysUntil } from "@/lib/ethiopian-date";
import { eventDateGregorian, eventDateLong, eventTimeText, eventVenueText } from "@/lib/event-display";
import type { EventStatus, JubileeEvent } from "@/lib/events";
import { gz } from "@/lib/geez";
import { eventPath } from "@/lib/links";
import { MEDIA_LINK_LABELS, mediaLinkAt } from "@/lib/media-links";
import { openTelegramLink } from "@/lib/telegram-webapp";
import { Countdown } from "./Countdown";
import { PhotoStrip } from "./Gallery";
import { CalendarIcon, ClockIcon, PlaceIcon } from "./icons";
import shared from "./shared.module.css";
import styles from "./EventPopup.module.css";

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
  const media = mediaLinkAt(e, now);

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
            {e.speaker.photo && (
              // Uploads from the admin page are already 480×480 WebP and are served by Nginx,
              // outside Next.js, so the image optimizer must not fetch them.
              <Image src={e.speaker.photo} alt="" width={76} height={76} unoptimized={e.speaker.photo.startsWith("/uploads/")} />
            )}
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
              <b>{eventDateLong(e)}</b>
              <small>{eventDateGregorian(e)}</small>
            </div>
          </div>
          <div className={styles.row}>
            <span className={styles.ic}>
              <ClockIcon />
            </span>
            <div>
              <small>ሰዓት</small>
              <b>{eventTimeText(e)}</b>
            </div>
          </div>
          <div className={styles.row}>
            <span className={styles.ic}>
              <PlaceIcon />
            </span>
            <div>
              <small>ቦታ</small>
              <b>{eventVenueText(e)}</b>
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
        {media && (
          <a
            className={`${styles.media} ${media.kind === "live" ? styles.mediaLive : ""}`}
            href={media.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(ev) => {
              if (media.url.startsWith("https://t.me/") && openTelegramLink(media.url)) ev.preventDefault();
            }}
          >
            {MEDIA_LINK_LABELS[media.kind]}
          </a>
        )}
        {status === "past" && <p className={shared.note}>ይህ መርሐግብር ተጠናቋል።</p>}
        {status === "past" && e.photos.length > 0 && (
          <div className={styles.photos}>
            <PhotoStrip photos={e.photos} title={e.shortTitle} />
            {e.photoCount > e.photos.length && (
              <Link href={`${eventPath(e.slug)}#photos`} className={styles.allPhotos}>
                ሁሉንም ፎቶዎች ይመልከቱ ({e.photoCount})
              </Link>
            )}
          </div>
        )}

        <Link href={eventPath(e.slug)} className={styles.details}>
          ዝርዝር
          <span aria-hidden="true">›</span>
        </Link>
      </div>
    </aside>
  );
}
