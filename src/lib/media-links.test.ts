import { describe, expect, it } from "vitest";
import { addisInstant } from "./ethiopian-date";
import { LIVE_WINDOW_MS } from "./events";
import { isMediaUrl, LIVE_LINK_LEAD_MS, MEDIA_LINK_ERROR, MEDIA_LINK_TOO_LONG, mediaLinkAt, validateMediaUrl } from "./media-links";

describe("validateMediaUrl", () => {
  it.each([
    ["https://www.youtube.com/live/abc123", "https://www.youtube.com/live/abc123"],
    ["https://youtube.com/watch?v=abc", "https://youtube.com/watch?v=abc"],
    ["https://m.youtube.com/watch?v=abc", "https://m.youtube.com/watch?v=abc"],
    ["https://youtu.be/abc", "https://youtu.be/abc"],
    ["https://www.facebook.com/temro/videos/123", "https://www.facebook.com/temro/videos/123"],
    ["https://fb.watch/xyz/", "https://fb.watch/xyz/"],
    ["https://t.me/temro80/12", "https://t.me/temro80/12"],
    ["  youtu.be/abc  ", "https://youtu.be/abc"],
    ["WWW.YOUTUBE.COM/live/x", "https://www.youtube.com/live/x"],
  ])("accepts %s", (raw, url) => {
    expect(validateMediaUrl(raw)).toEqual({ ok: true, url });
  });

  it("empty means no link", () => {
    expect(validateMediaUrl("")).toEqual({ ok: true, url: null });
    expect(validateMediaUrl("   ")).toEqual({ ok: true, url: null });
  });

  it.each([
    "http://www.youtube.com/live/abc", // not https
    "https://example.com/live", // other site
    "https://youtube.com.evil.example/live", // look-alike
    "https://evilyoutube.com/live",
    "https://user:pw@youtube.com/live", // credentials
    "https://youtube.com:8443/live", // port
    "https://www.youtube.com/", // bare host
    "https://t.me",
    "javascript:alert(1)",
    "ftp://youtube.com/x",
    "not a link at all",
  ])("refuses %s with a friendly Amharic error", (raw) => {
    expect(validateMediaUrl(raw)).toEqual({ ok: false, error: MEDIA_LINK_ERROR });
  });

  it("refuses an address that is too long", () => {
    expect(validateMediaUrl(`https://youtu.be/${"a".repeat(500)}`)).toEqual({ ok: false, error: MEDIA_LINK_TOO_LONG });
  });

  it("isMediaUrl re-checks stored values", () => {
    expect(isMediaUrl("https://youtu.be/abc")).toBe(true);
    expect(isMediaUrl("https://example.com/x")).toBe(false);
    expect(isMediaUrl(null)).toBe(false);
    expect(isMediaUrl("")).toBe(false);
  });
});

describe("mediaLinkAt", () => {
  const startsAt = addisInstant({ year: 2026, month: 12, day: 20 }, 9, 30);
  const live = "https://www.youtube.com/live/abc";
  const recording = "https://youtu.be/rec";
  const day = (d: number, h: number, m = 0) => addisInstant({ year: 2026, month: 12, day: d }, h, m);

  it("shows the live link from an hour before the start until the live window ends", () => {
    const e = { startsAt, endDate: null, liveUrl: live, recordingUrl: null };
    expect(mediaLinkAt(e, startsAt - LIVE_LINK_LEAD_MS - 1)).toBeNull();
    expect(mediaLinkAt(e, startsAt - LIVE_LINK_LEAD_MS)).toEqual({ kind: "live", url: live });
    expect(mediaLinkAt(e, startsAt + LIVE_WINDOW_MS - 1)).toEqual({ kind: "live", url: live });
    expect(mediaLinkAt(e, startsAt + LIVE_WINDOW_MS)).toBeNull();
  });

  it("the recording takes over once the live window is over, and shows after the start without a live link", () => {
    const both = { startsAt, endDate: null, liveUrl: live, recordingUrl: recording };
    expect(mediaLinkAt(both, startsAt + 60_000)).toEqual({ kind: "live", url: live });
    expect(mediaLinkAt(both, day(22, 12))).toEqual({ kind: "recording", url: recording });
    const recOnly = { startsAt, endDate: null, liveUrl: null, recordingUrl: recording };
    expect(mediaLinkAt(recOnly, startsAt - 1)).toBeNull();
    expect(mediaLinkAt(recOnly, startsAt)).toEqual({ kind: "recording", url: recording });
  });

  it("a program of several days stays live until the end of its last day", () => {
    const e = { startsAt, endDate: { year: 2026, month: 12, day: 21 }, liveUrl: live, recordingUrl: null };
    expect(mediaLinkAt(e, day(21, 20))).toEqual({ kind: "live", url: live });
    expect(mediaLinkAt(e, day(22, 1))).toBeNull();
  });

  it("never links a stored address that fails the rules", () => {
    expect(mediaLinkAt({ startsAt, endDate: null, liveUrl: "https://example.com/x", recordingUrl: null }, startsAt)).toBeNull();
  });
});
