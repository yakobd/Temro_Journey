import { describe, expect, it } from "vitest";
import { eventEndsAt } from "../src/lib/events";
import { eventsFromJson } from "../src/lib/events-json";
import { addisInstant } from "../src/lib/ethiopian-date";
import { relabelRsvp, rsvpButtons, rsvpButtonText, rsvpConfirmMessage, rsvpOpen, rsvpToast } from "./rsvp";

const EVENTS = eventsFromJson().map((e, i) => ({ ...e, id: i + 1 }));
const bySlug = (slug: string) => EVENTS.find((e) => e.slug === slug)!;
const ZEMA = bySlug("yaredawi-zema"); // እሑድ ታኅሣሥ ፲፩ (2026-12-20)
const RESEARCH = bySlug("research-paper-1"); // እሑድ ኅዳር ፳፯ (2026-12-06)
const DEC_7 = addisInstant({ year: 2026, month: 12, day: 7 }, 9, 0);

/** House style: no English words, committee spelling. */
function expectHouseStyle(text: string) {
  expect(text.replace(/<\/?b>/g, "")).not.toMatch(/[A-Za-z]/);
  for (const wrong of ["መርኃግብር", "እሁድ", "ህዳር"]) expect(text).not.toContain(wrong);
}

describe("rsvp buttons", () => {
  it("label shows whether the person said they are coming", () => {
    expect(rsvpButtonText(ZEMA, false, false)).toBe("🙋 እገኛለሁ");
    expect(rsvpButtonText(ZEMA, true, false)).toBe("✅ እገኛለሁ");
    expect(rsvpButtonText(ZEMA, true, true)).toBe(`✅ እገኛለሁ · ${ZEMA.shortTitle}`);
  });

  it("open until the program ends (its live window, or the end of its last day)", () => {
    expect(rsvpOpen(ZEMA, ZEMA.startsAt + 3_600_000)).toBe(true);
    expect(rsvpOpen(ZEMA, eventEndsAt(ZEMA) - 1)).toBe(true);
    expect(rsvpOpen(ZEMA, eventEndsAt(ZEMA))).toBe(false);
    const twoDays = { ...ZEMA, endDate: { year: 2026, month: 12, day: 21 } };
    expect(rsvpOpen(twoDays, addisInstant({ year: 2026, month: 12, day: 21 }, 23, 59))).toBe(true);
    expect(rsvpOpen(twoDays, addisInstant({ year: 2026, month: 12, day: 22 }, 0, 0))).toBe(false);
  });

  it("one row per open program; titles only when there are several", () => {
    expect(rsvpButtons([ZEMA], new Set(), DEC_7)).toEqual([[{ text: "🙋 እገኛለሁ", data: `rv:${ZEMA.id}` }]]);
    const rows = rsvpButtons([RESEARCH, ZEMA], new Set([ZEMA.id]), DEC_7);
    // ኅዳር ፳፯ is over on the 7th: only ZEMA's button, still titled since the message names two.
    expect(rows).toEqual([[{ text: `✅ እገኛለሁ · ${ZEMA.shortTitle}`, data: `rv:${ZEMA.id}` }]]);
  });

  it("relabels only the pressed program's button and keeps the rest of the keyboard", () => {
    const keyboard: { text: string; callback_data?: string; url?: string }[][] = [
      [{ text: "🙋 እገኛለሁ · ሀ", callback_data: `rv:${ZEMA.id}` }],
      [{ text: "🙋 እገኛለሁ · ለ", callback_data: `rv:${RESEARCH.id}` }],
      [{ text: "ዝርዝሩን ይመልከቱ", url: "https://example.org/events/x" }],
      [{ text: "ሌሎች መርሐግብሮች", callback_data: "pick" }],
    ];
    const next = relabelRsvp(keyboard, ZEMA, true)!;
    expect(next[0][0]).toEqual({ text: `✅ እገኛለሁ · ${ZEMA.shortTitle}`, callback_data: `rv:${ZEMA.id}` });
    expect(next.slice(1)).toEqual(keyboard.slice(1));
    expect(keyboard[0][0].text).toBe("🙋 እገኛለሁ · ሀ"); // the input is untouched
    const single = relabelRsvp([[{ text: "✅ እገኛለሁ", callback_data: `rv:${ZEMA.id}` }]], ZEMA, false)!;
    expect(single[0][0].text).toBe("🙋 እገኛለሁ");
  });

  it("null when the keyboard has no button for that program", () => {
    expect(relabelRsvp([[{ text: "ሌሎች መርሐግብሮች", callback_data: "pick" }]], ZEMA, true)).toBeNull();
    expect(relabelRsvp([], ZEMA, true)).toBeNull();
  });
});

describe("rsvp messages", () => {
  it("are Amharic in the committee's spelling", () => {
    expectHouseStyle(rsvpToast(ZEMA, true));
    expectHouseStyle(rsvpToast(ZEMA, false));
    const text = rsvpConfirmMessage(ZEMA);
    expect(text).toContain(ZEMA.title);
    expect(text).toContain("እንደሚገኙ ተመዝግቧል");
    expectHouseStyle(text);
  });
});
