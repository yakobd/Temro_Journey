/**
 * Links to the message page, prefilled. The audience and button go in the query (read on the
 * server); the text goes in the hash, which never leaves the browser, so a long Amharic message
 * cannot overflow a URL limit at Nginx or Node. Pure.
 */

export interface ComposeLink {
  to?: "all" | "event" | "person";
  /** Audience program's slug, for to=event */
  event?: string;
  /** Subscriber id, for to=person */
  person?: number;
  button?: "none" | "map" | "event";
  /** The program whose page the button opens, for button=event */
  slug?: string;
  text?: string;
}

export function composeHref(link: ComposeLink): string {
  const q = new URLSearchParams();
  if (link.to) q.set("to", link.to);
  if (link.event) q.set("event", link.event);
  if (link.person !== undefined) q.set("person", String(link.person));
  if (link.button) q.set("button", link.button);
  if (link.slug) q.set("page", link.slug);
  const query = q.toString();
  const hash = link.text ? `#text=${encodeURIComponent(link.text)}` : "";
  return `/admin/messages/new${query ? `?${query}` : ""}${hash}`;
}

/** The prefilled text from location.hash ("#text=…"), or null. */
export function textFromHash(hash: string): string | null {
  // Encoded text has no line breaks, but take everything after "text=" regardless.
  const m = /^#?text=([\s\S]*)$/.exec(hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}
