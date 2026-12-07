/**
 * Telegram deep links into the bot: https://t.me/<bot>?start=<payload>.
 * Shared by the web app (builds links) and the bot (parses /start payloads).
 *
 *   all       → remind me about every program
 *   e_<slug>     → remind me about one program
 *   rsvp_<slug>  → "እገኛለሁ": I will come to this program
 *
 * Slugs never contain "_", so the prefixes cannot be confused.
 */

export const START_ALL = "all";
const EVENT_PREFIX = "e_";
const RSVP_PREFIX = "rsvp_";

/** Telegram allows A–Z a–z 0–9 _ - in start payloads, up to 64 characters. */
const MAX_PAYLOAD_LENGTH = 64;
/** Event slugs as stored: lowercase words joined by hyphens. */
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Telegram usernames: 5–32 characters, letters, digits and underscores. */
const USERNAME_RE = /^[A-Za-z0-9_]{5,32}$/;

export type StartPayload =
  | { kind: "none" }
  | { kind: "all" }
  | { kind: "event"; slug: string }
  | { kind: "rsvp"; slug: string }
  | { kind: "invalid"; raw: string };

/** Payload for one program, or null if the slug cannot be carried in a start link. */
export function eventStartPayload(slug: string): string | null {
  const payload = EVENT_PREFIX + slug;
  return SLUG_RE.test(slug) && payload.length <= MAX_PAYLOAD_LENGTH ? payload : null;
}

/** Payload for "እገኛለሁ" on one program, or null if the slug cannot be carried in a start link. */
export function rsvpStartPayload(slug: string): string | null {
  const payload = RSVP_PREFIX + slug;
  return SLUG_RE.test(slug) && payload.length <= MAX_PAYLOAD_LENGTH ? payload : null;
}

/** Parse the text after "/start ". Anything unexpected is "invalid", never an error. */
export function parseStartPayload(raw: string | undefined): StartPayload {
  const text = (raw ?? "").trim();
  if (text === "") return { kind: "none" };
  if (text === START_ALL) return { kind: "all" };
  if (text.startsWith(EVENT_PREFIX) && text.length <= MAX_PAYLOAD_LENGTH) {
    const slug = text.slice(EVENT_PREFIX.length);
    if (SLUG_RE.test(slug)) return { kind: "event", slug };
  }
  if (text.startsWith(RSVP_PREFIX) && text.length <= MAX_PAYLOAD_LENGTH) {
    const slug = text.slice(RSVP_PREFIX.length);
    if (SLUG_RE.test(slug)) return { kind: "rsvp", slug };
  }
  return { kind: "invalid", raw: text };
}

/** https://t.me/<bot>?start=<payload>, or null when the bot username is missing or malformed. */
export function botStartLink(botUsername: string | undefined, payload: string): string | null {
  const username = (botUsername ?? "").trim().replace(/^@/, "");
  if (!USERNAME_RE.test(username)) return null;
  return `https://t.me/${username}?start=${encodeURIComponent(payload)}`;
}
