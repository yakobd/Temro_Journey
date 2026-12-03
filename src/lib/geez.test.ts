import { describe, expect, it } from "vitest";
import { gz, toGeez } from "./geez";

describe("toGeez", () => {
  it("writes units and tens", () => {
    expect(toGeez(1)).toBe("፩");
    expect(toGeez(9)).toBe("፱");
    expect(toGeez(10)).toBe("፲");
    expect(toGeez(13)).toBe("፲፫");
    expect(toGeez(27)).toBe("፳፯");
    expect(toGeez(30)).toBe("፴");
    expect(toGeez(99)).toBe("፺፱");
  });

  it("writes the 14 stop numbers", () => {
    expect(Array.from({ length: 14 }, (_, i) => gz(i + 1))).toEqual([
      "፩", "፪", "፫", "፬", "፭", "፮", "፯", "፰", "፱", "፲", "፲፩", "፲፪", "፲፫", "፲፬",
    ]);
  });

  it("writes hundreds without a leading ፩", () => {
    expect(toGeez(100)).toBe("፻");
    expect(toGeez(101)).toBe("፻፩");
    expect(toGeez(110)).toBe("፻፲");
    expect(toGeez(200)).toBe("፪፻");
    expect(toGeez(1000)).toBe("፲፻");
    expect(toGeez(1100)).toBe("፲፩፻");
  });

  it("writes the year 2019", () => {
    expect(toGeez(2019)).toBe("፳፻፲፱");
  });

  it("writes ten thousands", () => {
    expect(toGeez(10000)).toBe("፼");
    expect(toGeez(10100)).toBe("፼፻");
    expect(toGeez(20000)).toBe("፪፼");
    expect(toGeez(1_000_000)).toBe("፻፼");
  });

  it("rejects numbers Ge'ez cannot write", () => {
    expect(() => toGeez(0)).toThrow(RangeError);
    expect(() => toGeez(-3)).toThrow(RangeError);
    expect(() => toGeez(1.5)).toThrow(RangeError);
  });
});
