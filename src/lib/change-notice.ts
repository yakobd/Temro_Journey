/**
 * After an admin saves an upcoming program: should its subscribers be told, and what would the
 * message say? Only changes that matter to someone planning to come count: the date, the start
 * time (and whether it is confirmed), the venue, cancelling (unpublishing) or bringing a
 * program back, and a livestream link added or changed. The admin page offers the prefilled
 * text; it is NEVER sent automatically. A live link counts until the program ends (it is often
 * added on the day); everything else only before the program starts.
 */

import { toAddis } from "./ethiopian-date";
import { eventDateLong, eventTimeText, eventVenueText } from "./event-display";
import { eventEndsAt, toJubileeEvent, type EventRecord } from "./events";
import { MEDIA_LINK_LABELS } from "./media-links";

export type ChangeKind =
  | "cancelled"
  | "restored"
  | "dateMoved"
  | "timeConfirmed"
  | "timeChanged"
  | "timeUnconfirmed"
  | "venueConfirmed"
  | "venueChanged"
  | "venueRemoved"
  | "liveAdded"
  | "liveChanged";

export interface ChangeNotice {
  kinds: ChangeKind[];
  /** Plain text for the message (the admin can edit it) */
  text: string;
  /** The message's button: the program's page, or the map for a cancelled program (its page is gone) */
  button: "event" | "map";
}

type Noticed = EventRecord & { published: boolean };

function addisDay(at: number): string {
  const d = toAddis(at);
  return `${d.year}-${d.month}-${d.day}`;
}

function addisClock(at: number): string {
  const d = toAddis(at);
  return `${d.hour}:${d.minute}`;
}

const time = (v: Date | number) => (typeof v === "number" ? v : v.getTime());
const dateKey = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** What changed, in the order the message lists it. */
export function changeKinds(before: Noticed, after: Noticed): ChangeKind[] {
  if (before.published && !after.published) return ["cancelled"];
  if (!after.published) return [];
  const kinds: ChangeKind[] = [];
  if (!before.published) kinds.push("restored");

  const b = time(before.startsAt);
  const a = time(after.startsAt);
  if (addisDay(b) !== addisDay(a) || dateKey(before.endDate) !== dateKey(after.endDate)) kinds.push("dateMoved");

  if (!before.startTimeConfirmed && after.startTimeConfirmed) kinds.push("timeConfirmed");
  else if (before.startTimeConfirmed && !after.startTimeConfirmed) kinds.push("timeUnconfirmed");
  else if (after.startTimeConfirmed && (addisClock(b) !== addisClock(a) || (before.timeLabel ?? null) !== (after.timeLabel ?? null))) {
    kinds.push("timeChanged");
  }

  const vb = before.venue?.trim() || null;
  const va = after.venue?.trim() || null;
  if (!vb && va) kinds.push("venueConfirmed");
  else if (vb && !va) kinds.push("venueRemoved");
  else if (vb && va && vb !== va) kinds.push("venueChanged");

  const lb = before.liveUrl?.trim() || null;
  const la = after.liveUrl?.trim() || null;
  if (!lb && la) kinds.push("liveAdded");
  else if (lb && la && lb !== la) kinds.push("liveChanged");

  return kinds;
}

/**
 * The notice for a saved program, or null when there is nothing to tell (no relevant change,
 * or the program is already over).
 */
export function changeNotice(before: Noticed, after: Noticed, now: number): ChangeNotice | null {
  const e = toJubileeEvent(after);
  if (now >= eventEndsAt(e)) return null;
  let kinds = changeKinds(before, after);
  // Once it has started, only a live link is still news.
  if (Math.max(time(before.startsAt), time(after.startsAt)) <= now) kinds = kinds.filter((k) => k === "liveAdded" || k === "liveChanged");
  if (kinds.length === 0) return null;

  if (kinds[0] === "cancelled") {
    return { kinds, text: `${e.title} እንደማይካሄድ በአክብሮት እናሳውቃለን።`, button: "map" };
  }

  const lines = [e.title];
  for (const kind of kinds) {
    switch (kind) {
      case "restored":
        lines.push("መርሐግብሩ በድጋሚ ይካሄዳል።");
        break;
      case "dateMoved":
        lines.push(`ቀኑ ተቀይሯል፦ ${eventDateLong(e)}`);
        break;
      case "timeConfirmed":
        lines.push(`ሰዓቱ ተረጋግጧል፦ ${eventTimeText(e)}`);
        break;
      case "timeChanged":
        lines.push(`ሰዓቱ ተቀይሯል፦ ${eventTimeText(e)}`);
        break;
      case "timeUnconfirmed":
        lines.push("ሰዓቱ በድጋሚ በቅርቡ ይገለጻል።");
        break;
      case "venueConfirmed":
        lines.push(`ቦታው ተረጋግጧል፦ ${eventVenueText(e)}`);
        break;
      case "venueChanged":
        lines.push(`ቦታው ተቀይሯል፦ ${eventVenueText(e)}`);
        break;
      case "venueRemoved":
        lines.push("ቦታው በድጋሚ በቅርቡ ይገለጻል።");
        break;
      case "liveAdded":
      case "liveChanged":
        lines.push(`${MEDIA_LINK_LABELS.live}፦ ${after.liveUrl?.trim()}`);
        break;
      case "cancelled":
        break;
    }
  }
  lines.push("", `ቀን፦ ${eventDateLong(e)}`, `ሰዓት፦ ${eventTimeText(e)}`, `ቦታ፦ ${eventVenueText(e)}`);
  return { kinds, text: lines.join("\n"), button: "event" };
}
