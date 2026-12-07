import { describe, expect, it } from "vitest";
import { eventsFromJson } from "../src/lib/events-json";
import {
  PICKER_PAGE_SIZE,
  clampPage,
  encodeCallback,
  pageCount,
  parseCallback,
  pickerButtonText,
  pickerPage,
  toggleSelection,
  type Callback,
  type PickerEvent,
  type Selection,
} from "./picker";

const EVENTS: PickerEvent[] = eventsFromJson().map((e, i) => ({ id: i + 1, shortTitle: e.shortTitle, startsAt: e.startsAt, endDate: e.endDate }));
const NONE: Selection = { all: false, ids: new Set() };
const sel = (...ids: number[]): Selection => ({ all: false, ids: new Set(ids) });

describe("callback data", () => {
  it("round-trips", () => {
    const callbacks: Callback[] = [
      { type: "all" },
      { type: "pick" },
      { type: "noop" },
      { type: "page", page: 2 },
      { type: "toggle", eventId: 14, page: 2 },
      { type: "rsvp", eventId: 7 },
      { type: "remind", eventId: 123456789 },
    ];
    for (const cb of callbacks) {
      const data = encodeCallback(cb);
      expect(data.length).toBeLessThanOrEqual(64);
      expect(parseCallback(data)).toEqual(cb);
    }
  });

  it("rejects unknown data", () => {
    for (const data of ["", "tg:", "tg:x:1", "pg:-1", "pg:1000", "delete", "tg:1:2:3", "rv:", "rv:x", "sb:1:2", "rv:1234567890", "xx:5"]) {
      expect(parseCallback(data)).toBeNull();
    }
  });
});

describe("paging", () => {
  it("counts pages", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(5)).toBe(1);
    expect(pageCount(6)).toBe(2);
    expect(pageCount(14)).toBe(3);
  });

  it("clamps pages", () => {
    expect(clampPage(-1, 3)).toBe(0);
    expect(clampPage(7, 3)).toBe(2);
    expect(clampPage(1, 3)).toBe(1);
  });

  it("shows one row per program and a nav row", () => {
    const first = pickerPage(EVENTS, NONE, 0);
    expect(first.pageCount).toBe(3);
    expect(first.rows).toHaveLength(PICKER_PAGE_SIZE + 1);
    const nav = first.rows[first.rows.length - 1];
    expect(nav.map((b) => b.text)).toEqual(["1 / 3", "ቀጣይ ›"]);
    expect(nav.map((b) => b.data)).toEqual(["noop", "pg:1"]);
  });

  it("shows both arrows in the middle and only back on the last page", () => {
    const middle = pickerPage(EVENTS, NONE, 1);
    expect(middle.rows[middle.rows.length - 1].map((b) => b.data)).toEqual(["pg:0", "noop", "pg:2"]);

    const last = pickerPage(EVENTS, NONE, 2);
    expect(last.rows).toHaveLength(EVENTS.length - 2 * PICKER_PAGE_SIZE + 1);
    expect(last.rows[last.rows.length - 1].map((b) => b.text)).toEqual(["‹ ቀዳሚ", "3 / 3"]);
  });

  it("clamps a page that no longer exists (programs passed meanwhile)", () => {
    const page = pickerPage(EVENTS.slice(0, 4), NONE, 2);
    expect(page.page).toBe(0);
    expect(page.rows).toHaveLength(4); // no nav row for a single page
  });

  it("toggle buttons carry the event id and the page", () => {
    const page = pickerPage(EVENTS, NONE, 1);
    expect(page.rows[0][0].data).toBe(`tg:${EVENTS[5].id}:1`);
  });

  it("marks chosen programs with ✓", () => {
    const page = pickerPage(EVENTS, sel(2), 0);
    expect(page.rows[0][0].text.startsWith("✓")).toBe(false);
    expect(page.rows[1][0].text).toBe("✓ ኅዳር ፳፯ · ጥናታዊ ጽሑፍ");
  });

  it("marks everything under all", () => {
    const page = pickerPage(EVENTS, { all: true, ids: new Set() }, 0);
    expect(page.rows.slice(0, PICKER_PAGE_SIZE).every(([b]) => b.text.startsWith("✓ "))).toBe(true);
  });

  it("labels a program with its Ethiopian date and short title", () => {
    expect(pickerButtonText(EVENTS[1], false)).toBe("ኅዳር ፳፯ · ጥናታዊ ጽሑፍ");
  });

  it("shows both days of a program of several days, compactly", () => {
    const timket = EVENTS.find((e) => e.shortTitle === "ጥምቀት ዐውደ ርእይ")!;
    expect(pickerButtonText(timket, true)).toBe("✓ ጥር ፲–፲፩ · ጥምቀት ዐውደ ርእይ");
  });
});

describe("toggleSelection", () => {
  const upcoming = [2, 3, 4];

  it("adds a program", () => {
    const { next, subscribed } = toggleSelection(sel(3), 2, upcoming);
    expect(subscribed).toBe(true);
    expect([...next.ids].sort()).toEqual([2, 3]);
    expect(next.all).toBe(false);
  });

  it("removes a program", () => {
    const { next, subscribed } = toggleSelection(sel(2, 3), 2, upcoming);
    expect(subscribed).toBe(false);
    expect([...next.ids]).toEqual([3]);
  });

  it("turns all into every other upcoming program, keeping older rows", () => {
    const { next, subscribed } = toggleSelection({ all: true, ids: new Set([1]) }, 3, upcoming);
    expect(subscribed).toBe(false);
    expect(next.all).toBe(false);
    expect([...next.ids].sort()).toEqual([1, 2, 4]);
  });

  it("does not change the input", () => {
    const before = sel(2);
    toggleSelection(before, 3, upcoming);
    expect([...before.ids]).toEqual([2]);
  });
});
