import { describe, expect, it } from "vitest";
import { botStatus, BOT_DOWN_AFTER_MS } from "../bot-health";
import { cardOnLeft } from "../map-layout";
import { activitySubject, activityText, flagChanges, parseActivity, personName } from "./activity";
import { composeHref, textFromHash } from "./compose-link";

describe("admin and message audit lines", () => {
  it("one Amharic line each, filed under the right subject", () => {
    const added = { kind: "adminAdded" as const, who: "አበበ (@abebe)", flags: { canEditPrograms: true, canSendMessages: false, receivesSummaries: false } };
    expect(activityText(added)).toBe("አስተዳዳሪ ጨመረ፦ አበበ (@abebe) · መርሐግብሮችን ማስተካከል");
    expect(activitySubject(added)).toBe("admins");
    expect(activityText({ kind: "adminRemoved", who: "አበበ" })).toBe("አስተዳዳሪ አስወገደ፦ አበበ");
    expect(
      activityText({ kind: "adminPermissions", who: "አበበ", changes: [{ flag: "canSendMessages", old: false, new: true }] }),
    ).toBe("ፈቃድ ቀየረ፦ አበበ · መልእክት መላክ ተፈቀደ");
    const queued = { kind: "broadcastQueued" as const, id: 3, audience: "ለሁሉም ተመዝጋቢዎች", count: 120 };
    expect(activityText(queued)).toBe("መልእክት #3 ላከ፦ ለሁሉም ተመዝጋቢዎች · 120 ሰዎች");
    expect(activitySubject(queued)).toBe("messages");
    expect(activityText({ kind: "broadcastCancelled", id: 3, audience: "ለአንድ ሰው" })).toBe("መልእክት #3 ሰረዘ፦ ለአንድ ሰው");
  });

  it("inbox lines name the message number only, never the sender or their words", () => {
    const replied = { kind: "inboxReplied" as const, messageId: 12 };
    expect(activityText(replied)).toBe("ለገቢ መልእክት #12 መልስ ላከ");
    expect(activitySubject(replied)).toBe("messages");
    expect(activityText({ kind: "inboxSetting", enabled: true })).toBe("ከተመዝጋቢዎች መልእክት መቀበልን አበራ");
    expect(activityText({ kind: "inboxSetting", enabled: false })).toBe("ከተመዝጋቢዎች መልእክት መቀበልን አጠፋ");
    expect(activitySubject({ kind: "inboxSetting", enabled: true })).toBe("settings");
    expect(parseActivity({ kind: "inboxReplied", messageId: 12 })).toEqual(replied);
    expect(parseActivity({ kind: "inboxSetting", enabled: false })).toEqual({ kind: "inboxSetting", enabled: false });
  });

  it("lists only the permissions that changed", () => {
    expect(
      flagChanges(
        { canEditPrograms: true, canSendMessages: false, receivesSummaries: false },
        { canEditPrograms: false, canSendMessages: false, receivesSummaries: true },
      ),
    ).toEqual([
      { flag: "canEditPrograms", old: true, new: false },
      { flag: "receivesSummaries", old: false, new: true },
    ]);
  });

  it("reads stored entries back, ignoring anything unexpected", () => {
    expect(parseActivity({ kind: "adminRemoved", who: "አበበ" })).toEqual({ kind: "adminRemoved", who: "አበበ" });
    expect(parseActivity([{ field: "title" }])).toBeNull();
    expect(parseActivity({ kind: "other" })).toBeNull();
    expect(parseActivity(null)).toBeNull();
  });

  it("names people with their username when they have one", () => {
    expect(personName({ firstName: "አበበ", username: "abebe" })).toBe("አበበ (@abebe)");
    expect(personName({ firstName: "አበበ", username: null })).toBe("አበበ");
  });
});

describe("compose links", () => {
  it("puts the audience in the query and the text in the hash", () => {
    const href = composeHref({ to: "event", event: "yaredawi-zema", button: "event", slug: "yaredawi-zema", text: "ቦታው ተቀይሯል፦ አዳራሹ\nቀን፦ …" });
    const [path, hash] = href.split("#");
    expect(path).toBe("/admin/messages/new?to=event&event=yaredawi-zema&button=event&page=yaredawi-zema");
    expect(textFromHash(`#${hash}`)).toBe("ቦታው ተቀይሯል፦ አዳራሹ\nቀን፦ …");
    expect(composeHref({ to: "person", person: 12 })).toBe("/admin/messages/new?to=person&person=12");
  });

  it("ignores a hash that is not ours or does not decode", () => {
    expect(textFromHash("")).toBeNull();
    expect(textFromHash("#add")).toBeNull();
    expect(textFromHash("#text=%E0%A4")).toBeNull();
  });
});

describe("bot heartbeat", () => {
  const now = Date.UTC(2026, 11, 6, 9);
  it("up within three minutes of the last beat, down after or without one", () => {
    expect(botStatus(now - 60_000, now)).toBe("up");
    expect(botStatus(now - BOT_DOWN_AFTER_MS, now)).toBe("up");
    expect(botStatus(now - BOT_DOWN_AFTER_MS - 1, now)).toBe("down");
    expect(botStatus(null, now)).toBe("down");
    expect(BOT_DOWN_AFTER_MS).toBe(180_000);
  });
});

describe("stop cards and the map controls", () => {
  const W = 390;
  // Controls: a 44px column at the right edge, 140px to 284px down.
  const controls = { left: 334, right: 378, top: 140, bottom: 284 };
  // A card 20px from its pin, 42px tall, its top 46px above the pin.
  const card = (y: number, width = 120) => ({ gap: 20, width, top: y - 46, bottom: y - 4 });

  it("moves a card that would sit under the controls to the left of its pin", () => {
    expect(cardOnLeft(150, card(200, 180), W, controls)).toBe(true);
  });

  it("keeps it on the right when clear of them (above, below, or short enough)", () => {
    expect(cardOnLeft(150, card(120, 180), W, controls)).toBe(false); // ends above
    expect(cardOnLeft(150, card(340, 180), W, controls)).toBe(false); // starts below
    expect(cardOnLeft(150, card(200, 100), W, controls)).toBe(false); // ends left of them
    expect(cardOnLeft(150, card(200, 180), W, null)).toBe(false); // controls hidden
  });

  it("keeps a small gap around the controls", () => {
    expect(cardOnLeft(150, card(200, 162), W, controls)).toBe(true); // right edge 332: inside the 6px gap
  });

  it("still puts it on the left near the right edge, as before", () => {
    expect(cardOnLeft(W - 150, card(500), W, controls)).toBe(true);
    expect(cardOnLeft(W - 150, card(500), W, null)).toBe(true);
  });

  it("a pin just past the right edge keeps its card on the right (off screen), not under the controls", () => {
    expect(cardOnLeft(W + 30, card(200), W, controls)).toBe(false);
    // Not level with the controls: the usual left side.
    expect(cardOnLeft(W + 30, card(500), W, controls)).toBe(true);
  });

  it("a pin under the controls, where both sides touch them: the usual side", () => {
    expect(cardOnLeft(356, card(200, 10), W, controls)).toBe(true);
  });
});
