import { describe, expect, it } from "vitest";
import { INBOX_DAILY_LIMIT, inboxDecision, inboxEnabled, MAX_INBOX_TEXT, MAX_REPLY_TEXT, REPLY_ERRORS, validateReplyText } from "./inbox";
import { rsvpCountText } from "./rsvp-text";

describe("inboxDecision", () => {
  it("saves ordinary text", () => {
    expect(inboxDecision("ሰላም፤ ስለ ታኅሣሥ መርሐግብር ጥያቄ አለኝ።", 0)).toBe("save");
  });

  it("leaves commands, blank text and non-text to the usual handling", () => {
    expect(inboxDecision("/my", 0)).toBe("ignore");
    expect(inboxDecision("   ", 0)).toBe("ignore");
    expect(inboxDecision(undefined, 0)).toBe("ignore");
  });

  it("refuses text that is too long (counting letters, not bytes)", () => {
    expect(inboxDecision("ሀ".repeat(MAX_INBOX_TEXT), 0)).toBe("save");
    expect(inboxDecision("ሀ".repeat(MAX_INBOX_TEXT + 1), 0)).toBe("too-long");
  });

  it("stops at the daily limit", () => {
    expect(inboxDecision("ሰላም", INBOX_DAILY_LIMIT - 1)).toBe("save");
    expect(inboxDecision("ሰላም", INBOX_DAILY_LIMIT)).toBe("limit");
  });
});

describe("validateReplyText", () => {
  it("trims, and refuses empty or too long", () => {
    expect(validateReplyText("  እናመሰግናለን  ")).toEqual({ ok: true, text: "እናመሰግናለን" });
    expect(validateReplyText("  ")).toEqual({ ok: false, error: REPLY_ERRORS.empty });
    expect(validateReplyText("ሀ".repeat(MAX_REPLY_TEXT + 1))).toEqual({ ok: false, error: REPLY_ERRORS.tooLong });
  });
});

describe("inboxEnabled", () => {
  it("is off when the settings row was never saved", async () => {
    const db = { appSetting: { findUnique: async () => null } };
    expect(await inboxEnabled(db as never)).toBe(false);
    const on = { appSetting: { findUnique: async () => ({ inboxEnabled: true }) } };
    expect(await inboxEnabled(on as never)).toBe(true);
  });
});

describe("rsvpCountText", () => {
  it("shows nothing for none, words for one, digits for more", () => {
    expect(rsvpCountText(0)).toBeNull();
    expect(rsvpCountText(null)).toBeNull();
    expect(rsvpCountText(undefined)).toBeNull();
    expect(rsvpCountText(1)).toBe("አንድ ሰው እንደሚገኝ ገልጿል");
    expect(rsvpCountText(37)).toBe("37 ሰዎች እንደሚገኙ ገልጸዋል");
  });
});
