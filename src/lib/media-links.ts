/**
 * Livestream and recording links of a program: https only, and only from YouTube, Facebook or
 * Telegram (t.me), so a mistyped or unexpected address never reaches the public pages. Pure;
 * the admin form and the server check with the same rules.
 *
 * When they show (a program's live window is from its start until eventEndsAt, the end of its
 * last day for a program of several days):
 * - liveUrl: "በቀጥታ ይከታተሉ" from an hour before the start until the program ends.
 * - recordingUrl: "ቪዲዮውን ይመልከቱ" once the program has started (and has no live link showing).
 */

import { eventEndsAt, type JubileeEvent } from "./events";

export const MAX_MEDIA_URL_LENGTH = 500;

/** Hosts allowed, without "www." / "m." (those are accepted for each). */
const HOSTS = ["youtube.com", "youtu.be", "facebook.com", "fb.watch", "t.me"] as const;

export const MEDIA_LINK_ERROR =
  "የዩቲዩብ፣ የፌስቡክ ወይም የቴሌግራም (t.me) አድራሻ ብቻ ያስገቡ፤ በ https:// የሚጀምር። ለምሳሌ፦ https://www.youtube.com/live/…";
export const MEDIA_LINK_TOO_LONG = "አድራሻው በጣም ረጅም ነው።";

/** The live link shows from this long before the start. */
export const LIVE_LINK_LEAD_MS = 60 * 60_000;

/**
 * A link as typed → the address to store, or an error in Amharic. Empty stays empty (no link).
 * "www.youtube.com/…" without the scheme gets https:// added; http:// is refused.
 */
export function validateMediaUrl(raw: string): { ok: true; url: string | null } | { ok: false; error: string } {
  const value = raw.trim();
  if (!value) return { ok: true, url: null };
  if (value.length > MAX_MEDIA_URL_LENGTH) return { ok: false, error: MEDIA_LINK_TOO_LONG };
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, error: MEDIA_LINK_ERROR };
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return { ok: false, error: MEDIA_LINK_ERROR };
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (!(HOSTS as readonly string[]).includes(host)) return { ok: false, error: MEDIA_LINK_ERROR };
  // A bare host is not a stream or a video.
  if (url.pathname === "/" && !url.search) return { ok: false, error: MEDIA_LINK_ERROR };
  return { ok: true, url: url.toString() };
}

/** Whether a stored address is one we would accept now (the public pages check again before linking). */
export function isMediaUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  const r = validateMediaUrl(value);
  return r.ok && r.url !== null;
}

export type MediaLink = { kind: "live"; url: string } | { kind: "recording"; url: string };

export const MEDIA_LINK_LABELS = { live: "በቀጥታ ይከታተሉ", recording: "ቪዲዮውን ይመልከቱ" } as const;

/** The link to show at `now`, if any: the live one during the program, the recording after it starts. */
export function mediaLinkAt(
  e: Pick<JubileeEvent, "startsAt" | "endDate"> & { liveUrl?: string | null; recordingUrl?: string | null },
  now: number,
): MediaLink | null {
  const live = isMediaUrl(e.liveUrl) ? e.liveUrl : null;
  const recording = isMediaUrl(e.recordingUrl) ? e.recordingUrl : null;
  const ends = eventEndsAt(e);
  if (live && now >= e.startsAt - LIVE_LINK_LEAD_MS && now < ends) return { kind: "live", url: live };
  if (recording && now >= e.startsAt) return { kind: "recording", url: recording };
  return null;
}
