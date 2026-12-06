"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { textFromHash } from "@/lib/admin/compose-link";
import type { ComposeContext } from "@/lib/admin/people-data";
import {
  BROADCAST_BUTTONS,
  BROADCAST_MAX_CHARS,
  broadcastHtml,
  QUIET_HOURS_TEXT,
  QUIET_UNTIL_HOUR,
  repeatWarning,
  textLength,
  validateBroadcastText,
  type Audience,
} from "@/lib/broadcast";
import { ethiopianTimeLabel } from "@/lib/ethiopian-date";
import { INITIAL_COMPOSE_STATE } from "../../compose-state";
import { queueBroadcast } from "../../team-actions";
import styles from "../../admin.module.css";

export interface ComposeInitial {
  to: "all" | "event" | "person" | null;
  eventId: number | null;
  button: "none" | "map" | "event";
  pageSlug: string | null;
}

interface Props {
  ctx: ComposeContext;
  initial: ComposeInitial;
  /** Queued now, it would wait for the morning */
  quietNow: boolean;
  /** Whether this server has a public https address (Telegram buttons need one) */
  buttonsWork: boolean;
}

// The text offered by "tell subscribers?" after a program change, from the link's hash.
const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const hashText = () => textFromHash(window.location.hash);
const noHashOnServer = () => null;

export function ComposeForm({ ctx, initial, quietNow, buttonsWork }: Props) {
  const [state, formAction, pending] = useActionState(queueBroadcast, INITIAL_COMPOSE_STATE);
  const prefill = useSyncExternalStore(subscribeHash, hashText, noHashOnServer);
  const [edited, setEdited] = useState<string | null>(null);
  const [to, setTo] = useState(initial.to);
  const [eventId, setEventId] = useState(initial.eventId ?? ctx.events.find((e) => e.published)?.id ?? null);
  const [button, setButton] = useState(initial.button);
  const [pageSlug, setPageSlug] = useState(initial.pageSlug ?? ctx.events.find((e) => e.published)?.slug ?? "");
  const [confirming, setConfirming] = useState(false);

  const text = edited ?? prefill ?? "";
  const checked = validateBroadcastText(text);
  const length = textLength(text.trim());
  const published = ctx.events.filter((e) => e.published);

  const audience: Audience | null =
    to === "all"
      ? { kind: "all" }
      : to === "event" && eventId !== null
        ? { kind: "event", eventId }
        : to === "person" && ctx.person
          ? { kind: "person", subscriberId: ctx.person.id }
          : null;
  const count =
    to === "all" ? ctx.allCount : to === "event" ? (ctx.events.find((e) => e.id === eventId)?.count ?? 0) : to === "person" && ctx.person?.active ? 1 : 0;
  const repeat = audience !== null && repeatWarning(ctx.recent, audience, ctx.now);
  const buttonLabel = button === "map" ? BROADCAST_BUTTONS.map : button === "event" && pageSlug ? BROADCAST_BUTTONS.event : null;

  const problem = !audience
    ? "መልእክቱ ለማን እንደሚላክ ይምረጡ።"
    : count === 0
      ? "ይህ መልእክት የሚደርሰው ተመዝጋቢ የለም።"
      : !checked.ok
        ? checked.error
        : null;

  return (
    <form action={formAction} className={styles.form}>
      <input type="hidden" name="to" value={to ?? ""} />
      <input type="hidden" name="eventId" value={to === "event" && eventId !== null ? eventId : ""} />
      <input type="hidden" name="personId" value={to === "person" && ctx.person ? ctx.person.id : ""} />
      <input type="hidden" name="button" value={button} />
      <input type="hidden" name="buttonSlug" value={button === "event" ? pageSlug : ""} />
      <input type="hidden" name="text" value={text} />

      <fieldset className={styles.fieldset} disabled={confirming}>
        <legend>ለማን</legend>
        <label className={styles.check}>
          <input type="radio" name="_to" checked={to === "all"} onChange={() => setTo("all")} />
          <span>
            ለሁሉም ተመዝጋቢዎች
            <small>{ctx.allCount} ንቁ ተመዝጋቢዎች</small>
          </span>
        </label>
        <label className={styles.check}>
          <input type="radio" name="_to" checked={to === "event"} onChange={() => setTo("event")} />
          <span>
            ለአንድ መርሐግብር ተመዝጋቢዎች
            <small>የመረጡትና ለሁሉም መርሐግብሮች የተመዘገቡ</small>
          </span>
        </label>
        {to === "event" && (
          <select className={styles.input} value={eventId ?? ""} onChange={(e) => setEventId(Number(e.target.value))} aria-label="መርሐግብር">
            {ctx.events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.shortTitle}
                {e.published ? "" : " (በካርታው ላይ አይታይም)"} — {e.count}
              </option>
            ))}
          </select>
        )}
        {ctx.person && (
          <label className={styles.check}>
            <input type="radio" name="_to" checked={to === "person"} onChange={() => setTo("person")} />
            <span>
              ለ{ctx.person.name} ብቻ
              {!ctx.person.active && <small>ማሳሰቢያ ስላቆሙ አይደርሳቸውም</small>}
            </span>
          </label>
        )}
      </fieldset>

      <fieldset className={styles.fieldset} disabled={confirming}>
        <legend>መልእክት</legend>
        <label className={styles.field}>
          <textarea
            className={`${styles.textarea} ${checked.ok || !text ? "" : styles.invalid}`}
            value={text}
            onChange={(e) => setEdited(e.target.value)}
            rows={8}
            aria-label="መልእክት"
            aria-describedby="compose-count"
          />
          <span id="compose-count" className={length > BROADCAST_MAX_CHARS ? styles.error : styles.hint}>
            {length} / {BROADCAST_MAX_CHARS}
          </span>
        </label>

        <label className={styles.field}>
          <span className={styles.label}>ቁልፍ</span>
          <select className={styles.input} value={button} onChange={(e) => setButton(e.target.value as ComposeInitial["button"])}>
            <option value="none">ያለ ቁልፍ</option>
            <option value="map">«{BROADCAST_BUTTONS.map}» (ካርታው)</option>
            {published.length > 0 && <option value="event">«{BROADCAST_BUTTONS.event}» (የመርሐግብር ገጽ)</option>}
          </select>
        </label>
        {button === "event" && (
          <select className={styles.input} value={pageSlug} onChange={(e) => setPageSlug(e.target.value)} aria-label="ቁልፉ የሚከፍተው መርሐግብር">
            {published.map((e) => (
              <option key={e.slug} value={e.slug}>
                {e.shortTitle}
              </option>
            ))}
          </select>
        )}
      </fieldset>

      <h2 className={styles.h2}>በቴሌግራም እንዲህ ይታያል</h2>
      <div className={styles.tgChat}>
        {/* broadcastHtml escapes the text: only the fixed header is markup. */}
        <div className={styles.tgBubble} dangerouslySetInnerHTML={{ __html: broadcastHtml(checked.ok ? checked.text : text.trim() || "…") }} />
        {buttonLabel && <div className={styles.tgButton}>{buttonLabel}</div>}
      </div>
      {buttonLabel && !buttonsWork && <p className={styles.hint}>ይህ አገልጋይ የሕዝብ አድራሻ ስለሌለው ቁልፉ እዚህ በሚላኩ መልእክቶች ላይ አይታይም።</p>}

      <div className={styles.saveBar}>
        {quietNow && (
          <p className={styles.hint}>
            {QUIET_HOURS_TEXT} መልእክት አይላክም፤ አሁን ከላኩት {ethiopianTimeLabel(QUIET_UNTIL_HOUR)} ላይ ይላካል።
          </p>
        )}
        {state.message && (
          <p className={`${styles.status} ${styles.bad}`} role="alert">
            {state.message}
          </p>
        )}
        {confirming ? (
          <>
            <p className={styles.status}>ለ{count} ሰዎች ይላክ?</p>
            {repeat && (
              <p className={styles.warnings} role="alert">
                ለእነዚህ ተመዝጋቢዎች ባለፉት ሰባት ቀናት ቢያንስ ሁለት መልእክቶች ተልከዋል። ሦስተኛ መልእክት ሊያሰለቻቸው ይችላል፤ አስፈላጊ መሆኑን ያረጋግጡ።
              </p>
            )}
            <button type="submit" className={styles.primary} disabled={pending}>
              {pending ? "በመላክ ላይ…" : "አዎ፣ ላክ"}
            </button>
            <button type="button" className={styles.btn} onClick={() => setConfirming(false)} disabled={pending}>
              ተመለስ ለማስተካከል
            </button>
          </>
        ) : (
          <>
            {problem && text && <p className={styles.error}>{problem}</p>}
            <button type="button" className={styles.primary} disabled={problem !== null} onClick={() => setConfirming(true)}>
              {audience && count > 0 ? `ቀጥል (ለ${count} ሰዎች)` : "ቀጥል"}
            </button>
          </>
        )}
      </div>
    </form>
  );
}
