import { describe, expect, it } from "vitest";
import rawFile from "../../reference/event-content.json";
import { auditedFields, planContentImport, type DbEventContent, type DbMonthTheme, type ImportPlan } from "./content-import";
import { eventContentFromJson, parseEventContent } from "./event-content";

const FILE = eventContentFromJson();
const NO_AUDITS = { events: new Map<number, Set<string>>(), months: new Map<number, Set<string>>() };
const SLUGS = Object.keys(rawFile.events);
const emptyDb = (): DbEventContent[] => SLUGS.map((slug, i) => ({ id: i + 1, slug, intro: null, content: [], goals: [] }));
const idOf = (db: DbEventContent[], slug: string) => db.find((e) => e.slug === slug)!.id;

/** What the import script does with a plan, on in-memory rows. */
function apply(plan: ImportPlan, events: DbEventContent[], themes: DbMonthTheme[]) {
  for (const fill of plan.events) Object.assign(events.find((e) => e.id === fill.id)!, fill.data);
  for (const fill of plan.months) {
    const row = themes.find((t) => t.month === fill.month);
    if (row) Object.assign(row, fill.data);
    else themes.push({ month: fill.month, name: null, purpose: null, ...fill.data });
  }
}

/** Audit rows the import writes for a plan. */
const auditRows = (plan: ImportPlan) => [
  ...plan.events.map((e) => ({ eventId: e.id, month: null, changes: e.changes })),
  ...plan.months.map((m) => ({ eventId: null, month: m.month, changes: m.changes })),
];

describe("event-content.json", () => {
  it("never keeps a field starting with _, at any level", () => {
    const json = JSON.stringify({ months: [...FILE.monthThemes], events: [...FILE.events] });
    expect(json).not.toMatch(/"_|_unconfirmed|_note|_readme/);
    for (const entry of FILE.events.values()) expect(Object.keys(entry).sort()).toEqual(["content", "goals", "intro"]);
    // The notes are there in the file, so this is a real test.
    expect(rawFile.events.thanksgiving._unconfirmed.length).toBeGreaterThan(0);
  });

  it("reads the committee's text, and leaves out months without a theme", () => {
    expect(FILE.events.get("thanksgiving")!.intro).toBe("ነባር አባላት (ባለውለታዎች እና አንጋፋዎች) የሚገናኙበት መርሐግብር።");
    expect(FILE.events.get("yaredawi-zema")!.content).toHaveLength(4);
    expect(FILE.events.get("run-and-walk")).toEqual({ intro: null, content: [], goals: [] });
    expect(FILE.monthThemes.get(4)).toEqual({ name: "የያሬዳዊ ዝማሬ እና የዜማ ወር", purpose: "በዚኽ ወቅት የዜማ መውረድ በቤተ ክርስቲያናችን የሚዘከር በመኾኑ" });
    expect(FILE.monthThemes.has(5)).toBe(false);
    expect(FILE.monthThemes.get(6)).toEqual({ name: "የቴክኖሎጂ ወር", purpose: null });
  });

  it("drops unknown and private fields, and empty lines", () => {
    const parsed = parseEventContent({
      _readme: "x",
      monthThemes: { _note: "x", "3": { name: " የምሥጋና ወር ", purpose: "", _secret: "x" } },
      events: { _draft: { intro: "x" }, a: { intro: "  ", content: ["ሀ", " "], goals: [], _unconfirmed: ["x"], speaker: "x" } },
    });
    expect([...parsed.events.keys()]).toEqual(["a"]);
    expect(parsed.events.get("a")).toEqual({ intro: null, content: ["ሀ"], goals: [] });
    expect(parsed.monthThemes.get(3)).toEqual({ name: "የምሥጋና ወር", purpose: null });
  });

  it("refuses a malformed file, saying where", () => {
    expect(() => parseEventContent({ monthThemes: { "14": { name: "x" } } })).toThrow(/1 to 13/);
    expect(() => parseEventContent({ events: { a: { content: "ሀ" } } })).toThrow(/events.a.content/);
    expect(() => parseEventContent({ events: { a: { intro: 3 } } })).toThrow(/events.a.intro/);
  });
});

describe("planContentImport", () => {
  it("fills every empty field the file has, with an audit entry for each program and month", () => {
    const db = emptyDb();
    const plan = planContentImport(FILE, db, [], NO_AUDITS);
    expect(plan.events.map((e) => e.slug)).toEqual([
      "thanksgiving",
      "yaredawi-zema",
      "technology",
      "children-and-parents",
      "deaf-community",
      "arts",
      "abinet-and-monasteries",
    ]);
    expect(plan.events[0].changes.map((c) => c.field)).toEqual(["intro", "content", "goals"]);
    expect(plan.months.map((m) => [m.month, m.exists])).toEqual([3, 4, 6, 7, 8, 9].map((m) => [m, false]));
    expect(plan.warnings).toEqual([]);
  });

  it("never overwrites: a field that has a value is left alone", () => {
    const db = emptyDb();
    db.find((e) => e.slug === "arts")!.content = ["በአስተዳዳሪ የተጻፈ"];
    const themes = [{ month: 4, name: "የአስተዳዳሪ ስያሜ", purpose: null }];
    const plan = planContentImport(FILE, db, themes, NO_AUDITS);
    const arts = plan.events.find((e) => e.slug === "arts")!;
    expect(Object.keys(arts.data)).toEqual(["goals"]);
    expect(plan.kept).toContain("arts.content");
    const month4 = plan.months.find((m) => m.month === 4)!;
    expect(month4).toMatchObject({ exists: true, data: { purpose: expect.any(String) } });
    expect(month4.data).not.toHaveProperty("name");
  });

  it("leaves alone a field in the audit log, even if empty (an admin cleared it on purpose)", () => {
    const db = emptyDb();
    const audited = auditedFields([
      { eventId: idOf(db, "thanksgiving"), month: null, changes: [{ field: "intro", old: "x", new: null }] },
      { eventId: null, month: 7, changes: [{ field: "monthPurpose", old: "x", new: null }] },
    ]);
    const plan = planContentImport(FILE, db, [], audited);
    expect(Object.keys(plan.events.find((e) => e.slug === "thanksgiving")!.data)).toEqual(["content", "goals"]);
    expect(plan.months.find((m) => m.month === 7)!.data).toEqual({ name: "የአባላት ወር" });
  });

  it("is idempotent: a second run fills nothing", () => {
    const db = emptyDb();
    const themes: DbMonthTheme[] = [];
    const first = planContentImport(FILE, db, themes, NO_AUDITS);
    apply(first, db, themes);
    const second = planContentImport(FILE, db, themes, auditedFields(auditRows(first)));
    expect(second.events).toEqual([]);
    expect(second.months).toEqual([]);
    expect(db.find((e) => e.slug === "deaf-community")!.goals).toHaveLength(3);
    expect(themes.find((t) => t.month === 9)!.name).toBe("የመዝጊያ ወር");
  });

  it("skips programs the database does not have, with a warning", () => {
    const db = emptyDb().filter((e) => e.slug !== "arts");
    const plan = planContentImport(FILE, db, [], NO_AUDITS);
    expect(plan.events.map((e) => e.slug)).not.toContain("arts");
    expect(plan.warnings).toEqual(['No program "arts" in the database: skipped.']);
  });

  it("has nothing private in what it writes", () => {
    const plan = planContentImport(FILE, emptyDb(), [], NO_AUDITS);
    expect(JSON.stringify(plan)).not.toMatch(/_unconfirmed|_note|Confirm|PDF/);
  });
});
