import { describe, expect, it } from "vitest";
import { MESSAGES } from "./event-form";
import { diffMonthTheme, formFromMonthTheme, parseMonth, readMonthThemeForm, validateMonthTheme } from "./month-theme-form";

const form = (name: string, purpose: string) => {
  const fd = new FormData();
  fd.set("name", name);
  fd.set("purpose", purpose);
  return readMonthThemeForm(fd);
};

describe("month theme form", () => {
  it("trims, and stores empty fields as null", () => {
    expect(validateMonthTheme(form(" የምሥጋና ወር ", ""))).toEqual({ ok: true, data: { name: "የምሥጋና ወር", purpose: null } });
    expect(formFromMonthTheme(null)).toEqual({ name: "", purpose: "" });
  });

  it("limits the lengths", () => {
    const r = validateMonthTheme(form("ሀ".repeat(81), "ሀ".repeat(301)));
    expect(!r.ok && r.errors).toEqual({ name: MESSAGES.tooLong, purpose: MESSAGES.tooLong });
  });

  it("records the changed fields for the audit log", () => {
    expect(diffMonthTheme(null, { name: "የጥር ወር", purpose: null })).toEqual([{ field: "monthName", old: null, new: "የጥር ወር" }]);
    expect(diffMonthTheme({ name: "ሀ", purpose: "ለ" }, { name: "ሀ", purpose: null })).toEqual([{ field: "monthPurpose", old: "ለ", new: null }]);
    expect(diffMonthTheme({ name: "ሀ", purpose: null }, { name: "ሀ", purpose: null })).toEqual([]);
  });

  it("accepts only Ethiopian months, 1 to 13", () => {
    expect(parseMonth("4")).toBe(4);
    expect(parseMonth("13")).toBe(13);
    for (const bad of ["0", "14", "x", "", null, "4.5"]) expect(parseMonth(bad)).toBeNull();
  });
});
