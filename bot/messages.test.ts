import { describe, expect, it } from "vitest";
import { eventsFromJson } from "../src/lib/events-json";
import { reminderSchedule } from "../src/lib/reminders";
import {
  COMMANDS,
  HELP_MESSAGE,
  INVITATION,
  adminError,
  adminLoginMessage,
  adminSummary,
  escapeHtml,
  eventDetails,
  myMessage,
  nextMessage,
  nextSendLines,
  programStatusLine,
  DETAILS_BUTTON,
  FORGET_BUTTONS,
  FORGET_CALLBACKS,
  FORGET_CONFIRM,
  FORGET_DONE,
  FORGET_KEPT,
  FORGET_NOTHING,
  PRIVACY_LINE,
  broadcastSummary,
  detailsButtons,
  reminderButtons,
  reminderLine,
  reminderMessage,
  remainingText,
  seasonText,
  subscribedAllMessage,
  subscribedEventMessage,
  welcomeMessage,
} from "./messages";

const EVENTS = eventsFromJson();
const bySlug = (slug: string) => EVENTS.find((e) => e.slug === slug)!;
const RESEARCH = bySlug("research-paper-1"); // እሑድ ኅዳር ፳፯, confirmed time and venue
const ZEMA = bySlug("yaredawi-zema"); // እሑድ ታኅሣሥ ፲፩, nothing confirmed
const NOV_1 = Date.UTC(2026, 10, 1);
const DEC_4_NOON = Date.parse("2026-12-04T12:00:00+03:00");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** House style for everything users read: committee spelling, no emoji dates, no English words. */
function expectHouseStyle(text: string) {
  for (const wrong of ["መርኃግብር", "እሁድ", "ህዳር"]) expect(text).not.toContain(wrong);
  for (const emoji of ["📅", "🕘", "📍"]) expect(text).not.toContain(emoji);
  // Ignore HTML tags and /commands; anything else in Latin letters is an English word.
  const words = text.replace(/<\/?b>/g, "").replace(/\/(start|next|my|stop|forget)\b/g, "");
  expect(words).not.toMatch(/[A-Za-z]/);
}

describe("building blocks", () => {
  it("escapes HTML", () => {
    expect(escapeHtml("a <b> & c")).toBe("a &lt;b&gt; &amp; c");
  });

  it("describes the season from the first and last program", () => {
    expect(seasonText(EVENTS)).toBe("ከኅዳር እስከ ግንቦት ፳፻፲፱ ዓ.ም");
  });

  it("shows confirmed details with bold text labels", () => {
    const text = eventDetails(RESEARCH);
    expect(text).toContain("<b>የጥናታዊ ጽሑፍ መርሐግብር</b>");
    expect(text).toContain("<b>ቀን፦</b> እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም");
    expect(text).toContain("<b>ሰዓት፦</b> ከጠዋቱ 3:30 ጀምሮ");
    expect(text).toContain("<b>ቦታ፦</b> ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ");
    expect(text).toContain("በፕሮፌሰር አባ ኃይለ ገብርኤል");
    expect(text).toContain("ርዕስ፦ ልብንና አእምሮን መጠበቅ");
    expectHouseStyle(text);
  });

  it("shows placeholders for unconfirmed time and venue, and invents nothing", () => {
    const text = eventDetails(ZEMA);
    expect(text).toContain("<b>ቀን፦</b> እሑድ ታኅሣሥ ፲፩ ቀን ፳፻፲፱ ዓ.ም");
    expect(text).toContain("<b>ሰዓት፦</b> ሰዓቱ በቅርቡ ይገለጻል");
    expect(text).toContain("<b>ቦታ፦</b> ቦታው በቅርቡ ይገለጻል");
    expect(text).not.toContain("ርዕስ");
    expect(text).not.toContain("3:30");
  });

  it("formats a reminder line with the offset in words, then ፦", () => {
    const [r14, r7, r3, r1] = reminderSchedule(RESEARCH);
    expect(reminderLine(r14)).toBe("• ከሁለት ሳምንት በፊት፦ እሑድ ኅዳር ፲፫ ከጠዋቱ 3:00");
    expect(reminderLine(r7)).toBe("• ከአንድ ሳምንት በፊት፦ እሑድ ኅዳር ፳ ከጠዋቱ 3:00");
    expect(reminderLine(r3)).toBe("• ከሦስት ቀን በፊት፦ ሐሙስ ኅዳር ፳፬ ከጠዋቱ 3:00");
    expect(reminderLine(r1)).toBe("• ከአንድ ቀን በፊት፦ ቅዳሜ ኅዳር ፳፮ ከምሽቱ 12:00");
  });

  it("/my line: program, date and the next reminder", () => {
    expect(programStatusLine(RESEARCH, NOV_1)).toBe("<b>ጥናታዊ ጽሑፍ</b> · ኅዳር ፳፯ · ቀጣይ ማሳሰቢያ፦ ኅዳር ፲፫");
    expect(programStatusLine(RESEARCH, DEC_4_NOON)).toBe("<b>ጥናታዊ ጽሑፍ</b> · ኅዳር ፳፯ · ቀጣይ ማሳሰቢያ፦ ኅዳር ፳፮");
    expect(programStatusLine(RESEARCH, Date.parse("2026-12-05T19:00:00+03:00"))).toBe(
      "<b>ጥናታዊ ጽሑፍ</b> · ኅዳር ፳፯ · ማሳሰቢያ አይላክም",
    );
  });

  it("lists the next sends across programs, earliest first", () => {
    expect(nextSendLines([RESEARCH, ZEMA], DEC_4_NOON, 3)).toEqual([
      "• ጥናታዊ ጽሑፍ፦ ቅዳሜ ኅዳር ፳፮ ከምሽቱ 12:00",
      "• ያሬዳዊ ዜማ፦ እሑድ ኅዳር ፳፯ ከጠዋቱ 3:00",
      "• ያሬዳዊ ዜማ፦ እሑድ ታኅሣሥ ፬ ከጠዋቱ 3:00",
    ]);
    expect(nextSendLines([], DEC_4_NOON, 3)).toEqual([]);
  });

  it("says how long is left", () => {
    expect(remainingText(12 * DAY + 5 * HOUR + 59_000)).toBe("12 ቀን ከ5 ሰዓት");
    expect(remainingText(3 * DAY)).toBe("3 ቀን");
    expect(remainingText(5 * HOUR + 20 * 60_000)).toBe("5 ሰዓት ከ20 ደቂቃ");
    expect(remainingText(20 * 60_000)).toBe("20 ደቂቃ");
    expect(remainingText(10_000)).toBe("1 ደቂቃ");
  });
});

describe("messages", () => {
  it("welcomes by name, with the season, the program count in digits and the offsets in words", () => {
    const text = welcomeMessage("Abebe <script>", EVENTS);
    expect(text).toContain("ሰላም Abebe &lt;script&gt;!");
    expect(text).toContain("የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል");
    expect(text).toContain("ከኅዳር እስከ ግንቦት ፳፻፲፱ ዓ.ም 14 መርሐግብሮች ይካሄዳሉ።");
    expect(text).toContain("ከእያንዳንዱ መርሐግብር ሁለት ሳምንት፣ አንድ ሳምንት፣ ሦስት ቀን እና አንድ ቀን በፊት በቴሌግራም እናስታውስዎታለን።");
    expect(text).not.toContain("፲፬");
    expectHouseStyle(welcomeMessage("አበበ", EVENTS));
  });

  it("puts a notice above the welcome for unknown or past programs", () => {
    expect(welcomeMessage("A", EVENTS, "unknown-program").startsWith("ይቅርታ")).toBe(true);
    expect(welcomeMessage("A", EVENTS, "past-program")).toContain("የማሳሰቢያ ጊዜው አልፏል");
  });

  it("confirms one program with the reminders still to come", () => {
    const text = subscribedEventMessage(RESEARCH, Date.UTC(2026, 10, 25));
    expect(text).toContain("✅ ማሳሰቢያ ተመዝግቧል።");
    expect(text).not.toContain("ከሁለት ሳምንት በፊት");
    expect(text).toContain("• ከአንድ ሳምንት በፊት፦ እሑድ ኅዳር ፳ ከጠዋቱ 3:00");
    expect(text).toContain("• ከሦስት ቀን በፊት፦ ሐሙስ ኅዳር ፳፬ ከጠዋቱ 3:00");
    expect(text).toContain("• ከአንድ ቀን በፊት፦ ቅዳሜ ኅዳር ፳፮ ከምሽቱ 12:00");
    expectHouseStyle(text);
  });

  it("two days before, only the evening-before reminder is left", () => {
    const text = subscribedEventMessage(RESEARCH, DEC_4_NOON);
    expect(text.match(/•/g)).toHaveLength(1);
    expect(text).toContain("• ከአንድ ቀን በፊት፦ ቅዳሜ ኅዳር ፳፮ ከምሽቱ 12:00");
  });

  it("says so when no reminder is left", () => {
    const text = subscribedEventMessage(RESEARCH, Date.parse("2026-12-05T19:00:00+03:00"));
    expect(text).toContain("ጊዜው በጣም ስለተቃረበ ከዚህ በኋላ የሚላክ ማሳሰቢያ የለም።");
    expect(text).not.toContain("•");
    expect(text).not.toContain("መርሐግብሩ ስለቀረበ");
  });

  it("'all' confirmation: only the next three sends, then a pointer to /my", () => {
    const upcoming = EVENTS.filter((e) => e.startsAt > DEC_4_NOON);
    const text = subscribedAllMessage(upcoming, DEC_4_NOON);
    expect(text).toBe(
      [
        "✅ ለሁሉም መርሐግብሮች ማሳሰቢያ ተመዝግቧል።",
        "ከእያንዳንዱ መርሐግብር ሁለት ሳምንት፣ አንድ ሳምንት፣ ሦስት ቀን እና አንድ ቀን በፊት መልእክት ይደርስዎታል።",
        "",
        "<b>ቀጣዮቹ ማሳሰቢያዎች፦</b>",
        "• ጥናታዊ ጽሑፍ፦ ቅዳሜ ኅዳር ፳፮ ከምሽቱ 12:00",
        "• ያሬዳዊ ዜማ፦ እሑድ ኅዳር ፳፯ ከጠዋቱ 3:00",
        "• ያሬዳዊ ዜማ፦ እሑድ ታኅሣሥ ፬ ከጠዋቱ 3:00",
        "",
        "ሙሉ ዝርዝሩን ለማየት /my ይጫኑ",
      ].join("\n"),
    );
    expectHouseStyle(text);
  });

  it("'all' confirmation with nothing left still points to /my", () => {
    const text = subscribedAllMessage([], DEC_4_NOON);
    expect(text).not.toContain("ቀጣዮቹ");
    expect(text).toContain("/my");
  });

  it("/next: countdown, live and finished", () => {
    const now = RESEARCH.startsAt - (2 * DAY + 3 * HOUR);
    expect(nextMessage(RESEARCH, now)).toContain("⏳ የቀረው ጊዜ፦ 2 ቀን ከ3 ሰዓት");
    expect(nextMessage(RESEARCH, RESEARCH.startsAt + HOUR)).toContain("ዛሬ እየተካሄደ ነው");
    expect(nextMessage(undefined, 0)).toContain("ተጠናቀዋል");
    expectHouseStyle(nextMessage(RESEARCH, now));
  });

  it("/my: one compact line per program", () => {
    expect(myMessage({ kind: "unknown" }, NOV_1)).toContain("/start");
    expect(myMessage({ kind: "stopped" }, NOV_1)).toContain("ቆመዋል");
    expect(myMessage({ kind: "some", chosen: [] }, NOV_1)).toContain("አልተመዘገቡም");

    const all = myMessage({ kind: "all", upcoming: [RESEARCH, ZEMA] }, DEC_4_NOON);
    expect(all).toBe(
      [
        "<b>የእርስዎ ማሳሰቢያዎች</b>",
        "ለሁሉም መርሐግብሮች ተመዝግበዋል።",
        "",
        "<b>ጥናታዊ ጽሑፍ</b> · ኅዳር ፳፯ · ቀጣይ ማሳሰቢያ፦ ኅዳር ፳፮",
        "<b>ያሬዳዊ ዜማ</b> · ታኅሣሥ ፲፩ · ቀጣይ ማሳሰቢያ፦ ኅዳር ፳፯",
      ].join("\n"),
    );
    const some = myMessage({ kind: "some", chosen: [ZEMA] }, DEC_4_NOON);
    expect(some.split("\n")).toHaveLength(3);
    expectHouseStyle(all);
  });

  it("/my for every upcoming program stays short enough for one phone screen", () => {
    const upcoming = EVENTS.filter((e) => e.startsAt > DEC_4_NOON);
    const text = myMessage({ kind: "all", upcoming }, DEC_4_NOON);
    expect(text.split("\n")).toHaveLength(3 + upcoming.length);
    for (const line of text.split("\n")) expect(line.replace(/<\/?b>/g, "").length).toBeLessThanOrEqual(60);
  });

  it("registers Amharic command descriptions", () => {
    expect(COMMANDS.map((c) => c.command)).toEqual(["start", "next", "my", "stop", "forget"]);
    for (const c of COMMANDS) expect(c.description).toMatch(/[ሀ-፿]/);
  });
});

describe("reminder message", () => {
  it("puts the header by offset first", () => {
    expect(reminderMessage(ZEMA, 14).split("\n")[0]).toBe("⏰ <b>ሁለት ሳምንት ቀረው</b>");
    expect(reminderMessage(ZEMA, 7).split("\n")[0]).toBe("⏰ <b>አንድ ሳምንት ቀረው</b>");
    expect(reminderMessage(ZEMA, 3).split("\n")[0]).toBe("⏰ <b>ሦስት ቀን ቀረው</b>");
    expect(reminderMessage(ZEMA, 1).split("\n")[0]).toBe("⏰ <b>ነገ ነው!</b>");
  });

  it("shows the details, with placeholders when time and venue are not confirmed", () => {
    const text = reminderMessage(ZEMA, 7);
    expect(text).toContain("<b>የያሬዳዊ ዜማ እና መዝሙር መርሐግብር</b>");
    expect(text).toContain("<b>ቀን፦</b> እሑድ ታኅሣሥ ፲፩ ቀን ፳፻፲፱ ዓ.ም");
    expect(text).toContain("<b>ሰዓት፦</b> ሰዓቱ በቅርቡ ይገለጻል");
    expect(text).toContain("<b>ቦታ፦</b> ቦታው በቅርቡ ይገለጻል");
    expect(text).not.toContain("ርዕስ");
  });

  it("includes topic and speaker when the program has them", () => {
    const text = reminderMessage(RESEARCH, 3);
    expect(text).toContain("ርዕስ፦ ልብንና አእምሮን መጠበቅ");
    expect(text).toContain("በፕሮፌሰር አባ ኃይለ ገብርኤል");
    expect(text).toContain("<b>ሰዓት፦</b> ከጠዋቱ 3:30 ጀምሮ");
    expect(text).toContain("<b>ቦታ፦</b> ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ");
  });

  it("ends with the invitation, in the committee's spelling", () => {
    const text = reminderMessage(ZEMA, 14);
    expect(text.endsWith(INVITATION)).toBe(true);
    expect(INVITATION).toContain("ኹላችኹም");
    expect(INVITATION).toContain("ተጋብዛችኋል");
    expectHouseStyle(text);
    expectHouseStyle(reminderMessage(RESEARCH, 1));
  });

  it("escapes HTML in titles", () => {
    expect(reminderMessage({ ...ZEMA, title: "A <b> & B" }, 7)).toContain("<b>A &lt;b&gt; &amp; B</b>");
  });

  it("has the map button only with an https web app, and always the picker", () => {
    expect(reminderButtons(null)).toEqual([[{ text: "ሌሎች መርሐግብሮች", data: "pick" }]]);
    expect(reminderButtons("https://example.org/")).toEqual([
      [{ text: "ካርታውን ክፈት", webAppUrl: "https://example.org/" }],
      [{ text: "ሌሎች መርሐግብሮች", data: "pick" }],
    ]);
  });

  it("links each program of the reminder to its page, only with an https web app", () => {
    expect(reminderButtons("https://80th.temro.org/", [ZEMA])[0]).toEqual([
      { text: "ዝርዝር ይመልከቱ", url: "https://80th.temro.org/events/yaredawi-zema" },
    ]);
    expect(reminderButtons(null, [ZEMA])).toEqual([[{ text: "ሌሎች መርሐግብሮች", data: "pick" }]]);
    expect(reminderButtons("http://localhost:3000/", [ZEMA]).flat().some((b) => "url" in b)).toBe(false);
    // One message for two programs: a button for each, named.
    expect(detailsButtons("https://80th.temro.org/", [RESEARCH, ZEMA])).toEqual([
      [{ text: "ዝርዝር ይመልከቱ · ጥናታዊ ጽሑፍ", url: "https://80th.temro.org/events/research-paper-1" }],
      [{ text: "ዝርዝር ይመልከቱ · ያሬዳዊ ዜማ", url: "https://80th.temro.org/events/yaredawi-zema" }],
    ]);
    expect(DETAILS_BUTTON).toBe("ዝርዝር ይመልከቱ");
  });
});

describe("admin messages", () => {
  it("summarises a run in one line, without English words", () => {
    const text = adminSummary({ sent: 12, skipped: 1, failed: 2, newlyInactive: 3 }, Date.UTC(2026, 11, 13, 6, 0));
    expect(text).not.toContain("\n");
    expect(text).toContain("እሑድ ታኅሣሥ ፬ ከጠዋቱ 3:00");
    expect(text).toContain("12 ተልኳል");
    expect(text).toContain("1 ጊዜው አልፎ ቀርቷል");
    expect(text).toContain("2 አልተሳካም");
    expect(text).toContain("3 ተጠቃሚዎች መልእክቶቻችንን አግደዋል");
    expect(text).not.toMatch(/ቦት/);
    expectHouseStyle(text);
  });

  it("alerts on errors, trimmed", () => {
    expect(adminError("boom")).toContain("boom");
    expect(adminError("x".repeat(2000)).length).toBeLessThan(600);
  });
});

describe("admin login message", () => {
  it("shows the link escaped, says it is single-use for ten minutes, in Amharic", () => {
    const text = adminLoginMessage("https://example.org/admin/login?token=abc_DEF-123&x=<1>");
    expect(text).toContain("https://example.org/admin/login?token=abc_DEF-123&amp;x=&lt;1&gt;");
    expect(text).toContain("ለአሥር ደቂቃ ብቻ");
    expect(text).toContain("አንድ ጊዜ ብቻ");
    expect(text.replace(/https?:\/\/\S+/, "")).not.toMatch(/[A-Za-z]{2,}/);
  });

  it("is never advertised: /admin is in neither the help text nor the command menu", () => {
    expect(HELP_MESSAGE).not.toContain("admin");
    expect(COMMANDS.map((c) => c.command as string)).not.toContain("admin");
  });
});

describe("privacy and /forget", () => {
  it("welcome says what we keep, why, and how to delete it", () => {
    const text = welcomeMessage("አበበ", EVENTS);
    expect(text).toContain(PRIVACY_LINE);
    expect(PRIVACY_LINE).toContain("የቴሌግራም ስምዎን");
    expect(PRIVACY_LINE).toContain("የተጠቃሚ ስምዎን");
    expect(PRIVACY_LINE).toContain("መርሐግብሮች");
    expect(PRIVACY_LINE).toContain("/forget");
    // Before the picker prompt, which stays the last line.
    expect(text.indexOf(PRIVACY_LINE)).toBeLessThan(text.indexOf("ማሳሰቢያ የሚፈልጉትን ከታች ይምረጡ፦"));
    expect(text.split("\n").at(-1)).toBe("ማሳሰቢያ የሚፈልጉትን ከታች ይምረጡ፦");
  });

  it("is in the help text and the command menu", () => {
    expect(HELP_MESSAGE).toContain("/forget");
    expect(COMMANDS.find((c) => c.command === "forget")?.description).toBe("መረጃዬን አጥፋ");
  });

  it("asks before deleting, with two distinct buttons, in house style", () => {
    expect(FORGET_CONFIRM).toContain("እርግጠኛ ነዎት?");
    expect(FORGET_CALLBACKS.yes).not.toBe(FORGET_CALLBACKS.no);
    for (const text of [FORGET_CONFIRM, FORGET_DONE, FORGET_NOTHING, FORGET_KEPT, FORGET_BUTTONS.yes, FORGET_BUTTONS.no]) expectHouseStyle(text);
    expect(FORGET_DONE).toContain("/start");
  });
});

describe("committee message summary", () => {
  const counts = { sent: 40, failed: 1, blocked: 2, waiting: 0 };
  it("names the audience and the counts in one line", () => {
    const text = broadcastSummary({ id: 7, audience: "event", audienceEventShortTitle: "ያሬዳዊ ዜማ", counts });
    expect(text).toBe("📢 የኮሚቴው መልእክት (#7፣ ለያሬዳዊ ዜማ ተመዝጋቢዎች) ተልኳል፦ 40 ደርሷል፣ 1 አልተሳካም፣ 2 መልእክቶቻችንን አግደዋል።");
    expect(text).not.toContain("\n");
  });

  it("never names the person of a one-person message", () => {
    expect(broadcastSummary({ id: 8, audience: "person", audienceEventShortTitle: null, counts })).toContain("ለአንድ ሰው");
    expect(broadcastSummary({ id: 9, audience: "all", audienceEventShortTitle: null, counts })).toContain("ለሁሉም ተመዝጋቢዎች");
  });
});
