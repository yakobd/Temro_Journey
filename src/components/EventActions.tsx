"use client";

import { useState } from "react";
import { getStatus, type JubileeEvent } from "@/lib/events";
import { eventPath } from "@/lib/links";
import { MEDIA_LINK_LABELS, mediaLinkAt } from "@/lib/media-links";
import { rsvpCountText } from "@/lib/rsvp-text";
import { botStartLink, eventStartPayload, rsvpStartPayload } from "@/lib/start-payload";
import { openTelegramLink, telegramWebApp } from "@/lib/telegram-webapp";
import { useNow } from "@/lib/use-now";
import { Countdown } from "./Countdown";
import { BellIcon } from "./icons";
import styles from "./EventActions.module.css";

/** Baked in at build time; the remind button stays disabled until it is set. */
const BOT_USERNAME = process.env.NEXT_PUBLIC_BOT_USERNAME;

interface Props {
  event: JubileeEvent;
}

/**
 * The live part of a program page: the countdown to its (first) day, or "ዛሬ እየተካሄደ ነው" /
 * "✓ ተጠናቋል"; the livestream ("በቀጥታ ይከታተሉ") or recording ("ቪዲዮውን ይመልከቱ") when there is one;
 * the buttons that open the bot to subscribe to this program and to say "እገኛለሁ"; sharing; and,
 * when the committee chose to show it, how many said they will come.
 */
export function EventActions({ event }: Props) {
  const now = useNow();
  // Alone in the list, a program that has not started is "next".
  const status = now === null ? null : getStatus(event, now, [event]);
  const payload = eventStartPayload(event.slug);
  const remindLink = payload ? botStartLink(BOT_USERNAME, payload) : null;
  const rsvpPayload = rsvpStartPayload(event.slug);
  const rsvpLink = rsvpPayload ? botStartLink(BOT_USERNAME, rsvpPayload) : null;
  const media = now === null ? null : mediaLinkAt(event, now);
  const count = rsvpCountText(event.rsvpCount);

  return (
    <section className={styles.card} aria-label="የመርሐግብሩ ሁኔታ">
      {status === "past" ? (
        <p className={`${styles.state} ${styles.done}`}>✓ ተጠናቋል</p>
      ) : status === "live" ? (
        <p className={`${styles.state} ${styles.live}`}>ዛሬ እየተካሄደ ነው</p>
      ) : (
        <>
          <p className={styles.label}>ለመርሐግብሩ የቀረው ጊዜ</p>
          <Countdown ms={now === null ? null : event.startsAt - now} className={styles.countdown} />
        </>
      )}

      {media && (
        <a
          className={`${styles.media} ${media.kind === "live" ? styles.mediaLive : ""}`}
          href={media.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            // A t.me link inside the Mini App opens in Telegram itself.
            if (media.url.startsWith("https://t.me/") && openTelegramLink(media.url)) e.preventDefault();
          }}
        >
          {media.kind === "live" ? <span className={styles.dot} aria-hidden /> : <PlayIcon />}
          {MEDIA_LINK_LABELS[media.kind]}
        </a>
      )}

      <div className={styles.buttons}>
        {status !== "past" && rsvpLink && (
          <a
            className={styles.rsvp}
            href={rsvpLink}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (openTelegramLink(rsvpLink)) e.preventDefault();
            }}
          >
            🙋 እገኛለሁ
          </a>
        )}
        {status !== "past" &&
          (remindLink ? (
            <a
              className={styles.remind}
              href={remindLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                // Inside the Telegram Mini App, open the bot chat in Telegram itself.
                if (openTelegramLink(remindLink)) e.preventDefault();
              }}
            >
              <BellIcon />
              አስታውሰኝ
            </a>
          ) : (
            <button type="button" className={styles.remind} disabled title="የቴሌግራም ማሳሰቢያው ገና አልተዘጋጀም።">
              <BellIcon />
              አስታውሰኝ
            </button>
          ))}
        <ShareButton slug={event.slug} title={event.title} />
      </div>
      {status !== "past" && rsvpLink && <p className={styles.hint}>«እገኛለሁ» በቴሌግራም ይመዘገባል፤ እያንዳንዱ ሰው አንድ ጊዜ ብቻ ይቆጠራል።</p>}
      {count && <p className={styles.count}>{count}</p>}
    </section>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
    </svg>
  );
}

/** Share the page: Telegram's share dialog in the Mini App, the phone's share sheet, or copy the link. */
function ShareButton({ slug, title }: { slug: string; title: string }) {
  const [note, setNote] = useState<string | null>(null);
  const [manual, setManual] = useState<string | null>(null);

  async function share() {
    // The page's own address, without the Mini App's launch data in the hash.
    const url = new URL(eventPath(slug), location.origin).toString();
    setManual(null);
    if (telegramWebApp()) {
      const link = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`;
      if (openTelegramLink(link)) return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNote("አገናኙ ተቀድቷል።");
      setTimeout(() => setNote(null), 2500);
    } catch {
      // No clipboard (e.g. plain http): show the link to copy by hand.
      setManual(url);
    }
  }

  return (
    <>
      <button type="button" className={styles.share} onClick={share}>
        <ShareIcon />
        አጋራ
      </button>
      {note && (
        <p className={styles.note} role="status">
          {note}
        </p>
      )}
      {manual && (
        <input className={styles.manual} readOnly value={manual} aria-label="የገጹ አገናኝ" onFocus={(e) => e.target.select()} autoFocus />
      )}
    </>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="18" cy="5" r="3" fill="currentColor" />
      <circle cx="6" cy="12" r="3" fill="currentColor" />
      <circle cx="18" cy="19" r="3" fill="currentColor" />
      <path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
