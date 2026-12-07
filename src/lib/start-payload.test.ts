import { describe, expect, it } from "vitest";
import { eventsFromJson } from "./events-json";
import { botStartLink, eventStartPayload, parseStartPayload, rsvpStartPayload } from "./start-payload";

describe("parseStartPayload", () => {
  it("reads a plain /start", () => {
    expect(parseStartPayload("")).toEqual({ kind: "none" });
    expect(parseStartPayload(undefined)).toEqual({ kind: "none" });
    expect(parseStartPayload("   ")).toEqual({ kind: "none" });
  });

  it("reads all", () => {
    expect(parseStartPayload("all")).toEqual({ kind: "all" });
  });

  it("reads e_<slug>", () => {
    expect(parseStartPayload("e_research-paper-1")).toEqual({ kind: "event", slug: "research-paper-1" });
    expect(parseStartPayload("e_thanksgiving")).toEqual({ kind: "event", slug: "thanksgiving" });
  });

  it("marks anything else invalid", () => {
    for (const raw of ["ALL", "e_", "e_Research", "e_bad slug", "e_a--b", "e_-a", "x_thanksgiving", "e_" + "a".repeat(63), "<b>"]) {
      expect(parseStartPayload(raw)).toEqual({ kind: "invalid", raw });
    }
  });

  it("round-trips every program's payload", () => {
    for (const e of eventsFromJson()) {
      const payload = eventStartPayload(e.slug);
      expect(payload).not.toBeNull();
      expect(parseStartPayload(payload!)).toEqual({ kind: "event", slug: e.slug });
    }
  });
});

describe("eventStartPayload", () => {
  it("refuses slugs a start link cannot carry", () => {
    expect(eventStartPayload("Has Space")).toBeNull();
    expect(eventStartPayload("a".repeat(63))).toBeNull();
    expect(eventStartPayload("a".repeat(62))).toBe("e_" + "a".repeat(62));
  });
});

describe("botStartLink", () => {
  it("builds a t.me link", () => {
    expect(botStartLink("temro_80_bot", "all")).toBe("https://t.me/temro_80_bot?start=all");
    expect(botStartLink("@temro_80_bot", "e_arts")).toBe("https://t.me/temro_80_bot?start=e_arts");
  });

  it("returns null without a usable username", () => {
    expect(botStartLink(undefined, "all")).toBeNull();
    expect(botStartLink("", "all")).toBeNull();
    expect(botStartLink("abc", "all")).toBeNull();
    expect(botStartLink("bad name", "all")).toBeNull();
  });
});

describe("rsvp payloads (እገኛለሁ)", () => {
  it("round-trips every program's rsvp payload, distinct from the reminder one", () => {
    for (const e of eventsFromJson()) {
      const payload = rsvpStartPayload(e.slug);
      expect(payload).toBe(`rsvp_${e.slug}`);
      expect(parseStartPayload(payload!)).toEqual({ kind: "rsvp", slug: e.slug });
    }
  });

  it("refuses what a start link cannot carry, and anything malformed", () => {
    expect(rsvpStartPayload("Has Space")).toBeNull();
    expect(rsvpStartPayload("a".repeat(60))).toBeNull();
    expect(rsvpStartPayload("a".repeat(59))).toBe("rsvp_" + "a".repeat(59));
    expect(parseStartPayload("rsvp_")).toEqual({ kind: "invalid", raw: "rsvp_" });
    expect(parseStartPayload("rsvp_Bad")).toEqual({ kind: "invalid", raw: "rsvp_Bad" });
    expect(parseStartPayload("rsvp_a_b")).toEqual({ kind: "invalid", raw: "rsvp_a_b" });
  });
});
