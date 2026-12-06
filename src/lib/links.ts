/** Links to the program pages, for the map, the share button and the bot. */

/** Slugs as stored: lowercase words joined by hyphens. */
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The program page's path, e.g. "/events/timket-exhibition". */
export function eventPath(slug: string): string {
  return `/events/${encodeURIComponent(slug)}`;
}

/**
 * The program page's full address on the public site (from WEBAPP_URL), or null when that
 * address is not https or the slug is malformed. Telegram's URL buttons need a public address;
 * a local http one would only open on the developer's own computer.
 */
export function eventPageUrl(base: string | null | undefined, slug: string): string | null {
  if (!base || !SLUG_RE.test(slug)) return null;
  let url: URL;
  try {
    url = new URL(eventPath(slug), base);
  } catch {
    return null;
  }
  return url.protocol === "https:" ? url.toString() : null;
}
