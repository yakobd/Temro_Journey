/**
 * Rules for program galleries on the admin page. Pure (the image work is in ./gallery.ts), so
 * the upload form, the server actions and the tests share them.
 *
 * Photos can be added once a program has started (they are photos of the program). They are
 * public at once, on the program page and, once the program is over, in its stop's popup on the map.
 */

import type { AuditChange } from "./event-form";

export const MAX_GALLERY_BYTES = 10 * 1024 * 1024;
export const GALLERY_MAX_SIDE = 1600;
export const GALLERY_THUMB_SIDE = 400;
export const MAX_CAPTION_LENGTH = 300;
/** Photos per program: enough for any gallery, and a bound on disk use. */
export const MAX_GALLERY_PHOTOS = 200;
export const GALLERY_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const GALLERY_ERRORS = {
  missing: "ፎቶ አልተመረጠም።",
  tooBig: "እያንዳንዱ ፎቶ ከአሥር ሜጋባይት መብለጥ የለበትም።",
  type: "የ jpg፣ png ወይም webp ፎቶ ብቻ ይስቀሉ።",
  unreadable: "ፎቶውን ማንበብ አልተቻለም፤ ሌላ ፎቶ ይሞክሩ።",
  notStarted: "ፎቶዎች መርሐግብሩ ከተጀመረ በኋላ ብቻ ይሰቀላሉ።",
  full: "ለአንድ መርሐግብር ከሁለት መቶ በላይ ፎቶ መስቀል አይቻልም።",
  captionTooLong: "መግለጫው ከሦስት መቶ ፊደላት መብለጥ የለበትም።",
  gone: "ፎቶው አልተገኘም፤ ገጹን ያድሱ።",
} as const;

/** The reminder on the upload form: photos are public; ask first, above all for children. */
export const GALLERY_CONSENT_NOTE =
  "የሚሰቅሏቸው ፎቶዎች ወዲያውኑ ለሕዝብ ይታያሉ። በፎቶው ላይ ያሉትን ሰዎች አስቀድመው ያስፈቅዱ፤ በተለይ ሕፃናት ካሉበት ከወላጆቻቸው ፈቃድ ሳያገኙ አይስቀሉ።";

/** Whether photos can be added to a program at `now`: from its start. */
export function galleryOpen(e: { startsAt: Date | number }, now: number): boolean {
  return now >= Number(e.startsAt);
}

/** A caption as typed → stored value (null for none), or an error. */
export function validateCaption(raw: unknown): { ok: true; caption: string | null } | { ok: false; error: string } {
  const caption = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!caption) return { ok: true, caption: null };
  if ([...caption].length > MAX_CAPTION_LENGTH) return { ok: false, error: GALLERY_ERRORS.captionTooLong };
  return { ok: true, caption };
}

/** The ids in their new order after moving one photo a place up (-1) or down (+1); null if it cannot move. */
export function movedOrder(ids: readonly number[], id: number, step: -1 | 1): number[] | null {
  const i = ids.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

// ---------------------------------------------------------------------------
// Audit: gallery changes go in the program's audit log. Uploading thirty photos should not push
// every other edit out of the list, so changes by the same admin within ten minutes are merged
// into one entry ("ፎቶዎች፦ 4 → 30").

export const GALLERY_MERGE_MS = 10 * 60_000;

export type GalleryAuditField = "gallery" | "galleryCaption" | "galleryOrder";

export interface LastAudit {
  id: number;
  telegramUserId: number;
  createdAt: number;
  changes: readonly AuditChange[];
}

/** Whether an entry holds only gallery changes. */
function galleryOnly(changes: readonly AuditChange[]): boolean {
  return changes.length > 0 && changes.every((c) => c.field === "gallery" || c.field === "galleryCaption" || c.field === "galleryOrder");
}

/**
 * The audit write for one gallery change: update the admin's latest entry if it is theirs,
 * recent and only about the gallery (a count change keeps its first "before"), else a new entry.
 */
export function galleryAudit(
  last: LastAudit | null,
  admin: { uid: number },
  now: number,
  change: AuditChange,
): { kind: "create"; changes: AuditChange[] } | { kind: "update"; id: number; changes: AuditChange[] } {
  const mergeable = last && last.telegramUserId === admin.uid && now - last.createdAt <= GALLERY_MERGE_MS && galleryOnly(last.changes);
  if (!mergeable) return { kind: "create", changes: [change] };
  const changes = [...last.changes];
  const same = change.field === "galleryCaption" ? -1 : changes.findIndex((c) => c.field === change.field);
  if (same >= 0) changes[same] = { ...change, old: changes[same].old };
  else changes.push(change);
  return { kind: "update", id: last.id, changes };
}

/** "ፎቶዎች፦ 4 → 5": the photo count before and after, as audit values. */
export function countChange(before: number, after: number): AuditChange {
  return { field: "gallery", old: String(before), new: String(after) };
}
