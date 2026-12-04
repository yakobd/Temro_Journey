import { describe, expect, it } from "vitest";
import { eventsFromJson } from "../src/lib/events-json";
import { reminderSchedule } from "../src/lib/reminders";
import {
  COMMANDS,
  escapeHtml,
  eventDetails,
  myMessage,
  nextMessage,
  programReminderLines,
  reminderLine,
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
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Every string the bot sends must keep the committee's spelling. */
function expectCommitteeSpelling(text: string) {
  for (const wrong of ["መርኃግብር", "እሁድ", "ህዳር"]) expect(text).not.toContain(wrong);
}

describe("building blocks", () => {
  it("escapes HTML", () => {
    expect(escapeHtml("a <b> & c")).toBe("a &lt;b&gt; &amp; c");
  });

  it("describes the season from the first and last program", () => {
    expect(seasonText(EVENTS)).toBe("ከኅዳር እስከ ግንቦት ፳፻፲፱ ዓ.ም");
  });

  it("shows confirmed details", () => {
    const text = eventDetails(RESEARCH);
    expect(text).toContain("<b>የጥናታዊ ጽሑፍ መርሐግብር</b>");
    expect(text).toContain("📅 እሑድ ኅዳር ፳፯ ቀን ፳፻፲፱ ዓ.ም");
    expect(text).toContain("🕘 ከጠዋቱ 3:30 ጀምሮ");
    expect(text).toContain("📍 ተምሮ ማስተማር ሰ/ት/ቤት አዳራሽ");
    expect(text).toContain("በፕሮፌሰር አባ ኃይለ ገብርኤል");
    expect(text).toContain("ርዕስ፦ ልብንና አእምሮን መጠበቅ");
  });

  it("shows placeholders for unconfirmed time and venue, and invents nothing", () => {
    const text = eventDetails(ZEMA);
    expect(text).toContain("📅 እሑድ ታኅሣሥ ፲፩ ቀን ፳፻፲፱ ዓ.ም");
    expect(text).toContain("🕘 ሰዓቱ በቅርቡ ይገለጻል");
    expect(text).toContain("📍 ቦታው በቅርቡ ይገለጻል");
    expect(text).not.toContain("ርዕስ");
    expect(text).not.toContain("3:30");
  });

  it("formats a reminder line with Ethiopian weekday, date and time", () => {
    const [, r7, r3] = reminderSchedule(RESEARCH);
    expect(reminderLine(r7)).toBe("• ከ፩ ሳምንት በፊት — እሑድ ኅዳር ፳ ከጠዋቱ 3:00");
    expect(reminderLine(r3)).toBe("• ከ፫ ቀን በፊት — ሐሙስ ኅዳር ፳፬ ከጠዋቱ 3:00");
  });

  it("lists the reminder days still to come for a program", () => {
    expect(programReminderLines(RESEARCH, NOV_1)).toBe(
      "<b>ጥናታዊ ጽሑፍ</b> · እሑድ ኅዳር ፳፯\n    ማሳሰቢያ፦ ኅዳር ፲፫፣ ኅዳር ፳፣ ኅዳር ፳፬",
    );
    expect(programReminderLines(RESEARCH, Date.UTC(2026, 11, 4))).toContain("ማሳሰቢያ አይላክም");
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
  it("welcomes by name, with the season and the reminder rule", () => {
    const text = welcomeMessage("Abebe <script>", EVENTS);
    expect(text).toContain("ሰላም Abebe &lt;script&gt;!");
    expect(text).toContain("የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል");
    expect(text).toContain("ከኅዳር እስከ ግንቦት ፳፻፲፱ ዓ.ም ፲፬ መርሐግብሮች ይካሄዳሉ።");
    expect(text).toContain("፪ ሳምንት፣ ፩ ሳምንት እና ፫ ቀን በፊት ከጠዋቱ 3:00");
    expectCommitteeSpelling(text);
  });

  it("puts a notice above the welcome for unknown or past programs", () => {
    expect(welcomeMessage("A", EVENTS, "unknown-program").startsWith("ይቅርታ")).toBe(true);
    expect(welcomeMessage("A", EVENTS, "past-program")).toContain("የማሳሰቢያ ጊዜው አልፏል");
  });

  it("confirms one program with the reminders still to come", () => {
    const text = subscribedEventMessage(RESEARCH, Date.UTC(2026, 10, 25));
    expect(text).toContain("✅ ማሳሰቢያ ተመዝግቧል።");
    expect(text).not.toContain("ከ፪ ሳምንት በፊት");
    expect(text).toContain("• ከ፩ ሳምንት በፊት — እሑድ ኅዳር ፳ ከጠዋቱ 3:00");
    expect(text).toContain("• ከ፫ ቀን በፊት — ሐሙስ ኅዳር ፳፬ ከጠዋቱ 3:00");
    expectCommitteeSpelling(text);
  });

  it("says so when no reminder is left", () => {
    const text = subscribedEventMessage(RESEARCH, Date.UTC(2026, 11, 4));
    expect(text).toContain("የሚላክ ማሳሰቢያ የለም");
    expect(text).not.toContain("•");
  });

  it("confirms all programs with each one's reminder days", () => {
    const upcoming = EVENTS.filter((e) => e.startsAt > NOV_1);
    const text = subscribedAllMessage(upcoming, NOV_1);
    expect(text).toContain("✅ ለሁሉም መርሐግብሮች ማሳሰቢያ ተመዝግቧል።");
    for (const e of upcoming) expect(text).toContain(`<b>${e.shortTitle}</b>`);
    expect(text.length).toBeLessThan(4096); // Telegram's message limit
    expectCommitteeSpelling(text);
  });

  it("/next: countdown, live and finished", () => {
    const now = RESEARCH.startsAt - (2 * DAY + 3 * HOUR);
    expect(nextMessage(RESEARCH, now)).toContain("⏳ የቀረው ጊዜ፦ 2 ቀን ከ3 ሰዓት");
    expect(nextMessage(RESEARCH, RESEARCH.startsAt + HOUR)).toContain("ዛሬ እየተካሄደ ነው");
    expect(nextMessage(undefined, 0)).toContain("ተጠናቀዋል");
  });

  it("/my in every state", () => {
    expect(myMessage({ kind: "unknown" }, NOV_1)).toContain("/start");
    expect(myMessage({ kind: "stopped" }, NOV_1)).toContain("ቆመዋል");
    expect(myMessage({ kind: "all", upcoming: [RESEARCH] }, NOV_1)).toContain("ለሁሉም መርሐግብሮች ተመዝግበዋል");
    expect(myMessage({ kind: "some", chosen: [] }, NOV_1)).toContain("አልተመዘገቡም");
    const some = myMessage({ kind: "some", chosen: [RESEARCH, ZEMA] }, NOV_1);
    expect(some).toContain("<b>ጥናታዊ ጽሑፍ</b>");
    expect(some).toContain("<b>ያሬዳዊ ዜማ</b>");
  });

  it("registers Amharic command descriptions", () => {
    expect(COMMANDS.map((c) => c.command)).toEqual(["start", "next", "my", "stop"]);
    for (const c of COMMANDS) expect(c.description).toMatch(/[ሀ-፿]/);
  });
});
