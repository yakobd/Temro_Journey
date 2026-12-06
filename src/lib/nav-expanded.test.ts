import { describe, expect, it } from "vitest";
import { NAV_EXPANDED_KEY, readNavExpanded, writeNavExpanded } from "./nav-expanded";

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

const blocked = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("the nav card's compact or expanded choice", () => {
  it("is compact until the user expands it", () => {
    expect(readNavExpanded(memoryStorage())).toBe(false);
    expect(readNavExpanded(null)).toBe(false);
  });

  it("is remembered for the session", () => {
    const s = memoryStorage();
    writeNavExpanded(s, true);
    expect(s.data.get(NAV_EXPANDED_KEY)).toBe("1");
    expect(readNavExpanded(s)).toBe(true);
    writeNavExpanded(s, false);
    expect(readNavExpanded(s)).toBe(false);
  });

  it("still works when storage is blocked (just not remembered)", () => {
    expect(() => writeNavExpanded(blocked, true)).not.toThrow();
    expect(readNavExpanded(blocked)).toBe(false);
  });
});
