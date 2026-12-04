import { describe, expect, it } from "vitest";
import { eventsFromJson } from "./events-json";
import { botStartLink, eventStartPayload, parseStartPayload } from "./start-payload";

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
