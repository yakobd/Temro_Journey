/**
 * The program picker: a paged inline keyboard of upcoming programs, each a
 * toggle. Pure (no grammY, no database) so paging and toggling are testable.
 */

import type { GregorianDate } from "../src/lib/ethiopian-date";
import { eventDateShort } from "../src/lib/event-display";

export const PICKER_PAGE_SIZE = 5;

export interface PickerEvent {
  id: number;
  shortTitle: string;
  startsAt: number;
  /** Last day of a program of several days, else null */
  endDate: GregorianDate | null;
}

/** What a subscriber has chosen: every program, or a set of event ids. */
export interface Selection {
  all: boolean;
  ids: ReadonlySet<number>;
}

export interface Button {
  text: string;
  data: string;
}

// ---------------------------------------------------------------------------
// Callback data (at most 64 bytes; ids keep it short)

export type Callback =
  | { type: "all" }
  | { type: "pick" }
  | { type: "page"; page: number }
  | { type: "toggle"; eventId: number; page: number }
  /** "እገኛለሁ": turn the subscriber's attendance for a program on or off */
  | { type: "rsvp"; eventId: number }
  /** "ማሳሰቢያም ላክልኝ": add one program to the subscriber's reminders */
  | { type: "remind"; eventId: number }
  | { type: "noop" };

export function encodeCallback(cb: Callback): string {
  switch (cb.type) {
    case "all":
      return "all";
    case "pick":
      return "pick";
    case "noop":
      return "noop";
    case "page":
      return `pg:${cb.page}`;
    case "toggle":
      return `tg:${cb.eventId}:${cb.page}`;
    case "rsvp":
      return `rv:${cb.eventId}`;
    case "remind":
      return `sb:${cb.eventId}`;
  }
}

/** Null for anything this bot did not produce (old or tampered buttons). */
export function parseCallback(data: string): Callback | null {
  if (data === "all" || data === "pick" || data === "noop") return { type: data };
  let m = /^pg:(\d{1,3})$/.exec(data);
  if (m) return { type: "page", page: Number(m[1]) };
  m = /^tg:(\d{1,9}):(\d{1,3})$/.exec(data);
  if (m) return { type: "toggle", eventId: Number(m[1]), page: Number(m[2]) };
  m = /^(rv|sb):(\d{1,9})$/.exec(data);
  if (m) return { type: m[1] === "rv" ? "rsvp" : "remind", eventId: Number(m[2]) };
  return null;
}

// ---------------------------------------------------------------------------
// Paging

export function pageCount(itemCount: number, pageSize = PICKER_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(itemCount / pageSize));
}

export function clampPage(page: number, count: number): number {
  return Math.min(Math.max(0, Math.floor(page)), count - 1);
}

export function isSelected(selection: Selection, eventId: number): boolean {
  return selection.all || selection.ids.has(eventId);
}

/** "✓ ኅዳር ፳፯ · ጥናታዊ ጽሑፍ", or "ጥር ፲–፲፩ · ጥምቀት ዐውደ ርእይ" for a program of several days */
export function pickerButtonText(event: PickerEvent, selected: boolean): string {
  const date = eventDateShort(event);
  return `${selected ? "✓ " : ""}${date} · ${event.shortTitle}`;
}

export interface PickerPage {
  page: number;
  pageCount: number;
  rows: Button[][];
}

/** One page of the picker: a row per program, then ‹ n/m › when there is more than one page. */
export function pickerPage(events: readonly PickerEvent[], selection: Selection, page: number): PickerPage {
  const count = pageCount(events.length);
  const current = clampPage(page, count);
  const slice = events.slice(current * PICKER_PAGE_SIZE, (current + 1) * PICKER_PAGE_SIZE);

  const rows: Button[][] = slice.map((e) => [
    {
      text: pickerButtonText(e, isSelected(selection, e.id)),
      data: encodeCallback({ type: "toggle", eventId: e.id, page: current }),
    },
  ]);

  if (count > 1) {
    const nav: Button[] = [];
    if (current > 0) nav.push({ text: "‹ ቀዳሚ", data: encodeCallback({ type: "page", page: current - 1 }) });
    // Page numbers in Arabic digits (Ge'ez numerals are only for dates and stop numbers).
    nav.push({ text: `${current + 1} / ${count}`, data: encodeCallback({ type: "noop" }) });
    if (current < count - 1) nav.push({ text: "ቀጣይ ›", data: encodeCallback({ type: "page", page: current + 1 }) });
    rows.push(nav);
  }

  return { page: current, pageCount: count, rows };
}

// ---------------------------------------------------------------------------
// Toggling

export interface ToggleResult {
  next: Selection;
  /** True if the program is now selected, false if it was removed */
  subscribed: boolean;
}

/**
 * Toggle one program. Removing a program while subscribed to "all" turns
 * "all" off and keeps every other upcoming program selected.
 */
export function toggleSelection(
  current: Selection,
  eventId: number,
  upcomingIds: readonly number[],
): ToggleResult {
  if (current.all) {
    const ids = new Set([...current.ids, ...upcomingIds]);
    ids.delete(eventId);
    return { next: { all: false, ids }, subscribed: false };
  }
  const ids = new Set(current.ids);
  if (ids.has(eventId)) {
    ids.delete(eventId);
    return { next: { all: false, ids }, subscribed: false };
  }
  ids.add(eventId);
  return { next: { all: false, ids }, subscribed: true };
}
