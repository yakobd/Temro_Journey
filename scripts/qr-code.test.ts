import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MIN_PNG_SIZE, QR_DARK, QUIET_ZONE, normaliseUrl, pngScale, qrFileName, qrMatrix, qrPng, qrSvg } from "./qr-code";

const URL_ = "https://80th.temro.org/";

describe("normaliseUrl", () => {
  it("accepts http(s) and normalises to ASCII", () => {
    expect(normaliseUrl(" https://80th.temro.org ")).toBe(URL_);
    expect(normaliseUrl("https://80th.temro.org/events/ኪነ-ጥበብ")).toMatch(/^https:\/\/80th\.temro\.org\/events\/%E1%8A%AA/);
    expect(normaliseUrl("https://ተምሮ.example/")).toMatch(/^https:\/\/xn--/);
  });

  it("refuses anything that is not a web address", () => {
    expect(() => normaliseUrl("80th.temro.org")).toThrow(/Not a web address/);
    expect(() => normaliseUrl("javascript:alert(1)")).toThrow(/Only http/);
  });
});

describe("qrMatrix", () => {
  const m = qrMatrix(URL_);

  it("is a square of modules with the three finder patterns in the corners", () => {
    expect(m.size).toBeGreaterThanOrEqual(21);
    expect((m.size - 17) % 4).toBe(0); // QR sizes are 17 + 4 × version
    // Finder pattern: a dark 7×7 ring with a dark 3×3 centre, in three corners.
    for (const [r0, c0] of [[0, 0], [0, m.size - 7], [m.size - 7, 0]]) {
      expect(m.dark[r0][c0]).toBe(true);
      expect(m.dark[r0 + 1][c0 + 1]).toBe(false);
      expect(m.dark[r0 + 3][c0 + 3]).toBe(true);
    }
  });

  it("is deterministic", () => {
    expect(qrMatrix(URL_).dark).toEqual(m.dark);
  });
});

describe("output", () => {
  const m = qrMatrix(URL_);

  it("SVG: white background with the quiet zone, maroon modules", () => {
    const svg = qrSvg(m);
    const total = m.size + 2 * QUIET_ZONE;
    expect(svg).toContain(`viewBox="0 0 ${total} ${total}"`);
    expect(svg).toContain(`fill="${QR_DARK}"`);
    expect(svg).toContain(`<rect width="${total}" height="${total}" fill="#FFFFFF"/>`);
    expect(svg).toContain(`M${QUIET_ZONE} ${QUIET_ZONE}h7`); // top-left finder starts after the quiet zone
  });

  it("PNG: at least 2000 px, whole pixels per module, white quiet zone, maroon finder corner", async () => {
    const png = await qrPng(m);
    const meta = await sharp(png).metadata();
    const scale = pngScale(m);
    expect(meta.width).toBe((m.size + 2 * QUIET_ZONE) * scale);
    expect(meta.width).toBeGreaterThanOrEqual(MIN_PNG_SIZE);
    expect(meta.density).toBe(300);

    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => {
      const i = (y * info.width + x) * info.channels;
      return `#${[data[i], data[i + 1], data[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    };
    expect(at(0, 0)).toBe("#FFFFFF");
    expect(at(QUIET_ZONE * scale - 1, QUIET_ZONE * scale - 1)).toBe("#FFFFFF");
    expect(at(QUIET_ZONE * scale, QUIET_ZONE * scale)).toBe(QR_DARK);
  });

  it("names files after the address", () => {
    expect(qrFileName(URL_)).toBe("80th.temro.org");
    expect(qrFileName("https://80th.temro.org/events/arts?x=1")).toBe("80th.temro.org-events-arts-x-1");
  });
});
