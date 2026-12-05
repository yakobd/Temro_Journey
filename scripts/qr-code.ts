/**
 * QR codes for the printed flyer: the matrix (qrcode-generator), drawn as SVG
 * and as a high-resolution PNG (sharp), dark maroon on white, with the quiet
 * zone the QR standard asks for. Used by scripts/qr.ts (npm run qr).
 */

import qrcode from "qrcode-generator";
import sharp from "sharp";

/** The brand maroon, darkened a little for print: still about 15:1 against white, so every scanner reads it. */
export const QR_DARK = "#4A1510";
export const QR_LIGHT = "#FFFFFF";
/** Modules of white around the code: 4 is the minimum the QR standard requires. */
export const QUIET_ZONE = 4;
/** About 17 cm wide at 300 dpi, so it can be printed large; each module is a whole number of pixels, so edges stay sharp. */
export const MIN_PNG_SIZE = 2000;
/** Error correction Q: about a quarter of the code can be smudged or folded and it still reads. */
export const ERROR_CORRECTION = "Q" as const;

export interface QrMatrix {
  /** The address that was encoded (normalised, ASCII only) */
  text: string;
  size: number;
  dark: boolean[][];
}

/** Check and normalise a web address: http(s) only; the host becomes punycode and the path is percent-encoded. */
export function normaliseUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error(`Not a web address: "${input}". Example: npm run qr -- https://80th.temro.org/`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error(`Only http(s) addresses, not ${url.protocol}`);
  return url.href;
}

export function qrMatrix(url: string): QrMatrix {
  const text = normaliseUrl(url);
  const qr = qrcode(0, ERROR_CORRECTION);
  qr.addData(text, "Byte");
  qr.make();
  const size = qr.getModuleCount();
  const dark = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => qr.isDark(r, c)));
  return { text, size, dark };
}

/** SVG in module units with a white background including the quiet zone; one path, crisp edges. */
export function qrSvg(m: QrMatrix, quiet = QUIET_ZONE): string {
  const total = m.size + 2 * quiet;
  const runs: string[] = [];
  for (let r = 0; r < m.size; r++) {
    let c = 0;
    while (c < m.size) {
      if (!m.dark[r][c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < m.size && m.dark[r][c]) c++;
      runs.push(`M${start + quiet} ${r + quiet}h${c - start}v1h-${c - start}z`);
    }
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total * 10}" height="${total * 10}" shape-rendering="crispEdges">`,
    `<title>${escapeXml(m.text)}</title>`,
    `<rect width="${total}" height="${total}" fill="${QR_LIGHT}"/>`,
    `<path fill="${QR_DARK}" d="${runs.join("")}"/>`,
    `</svg>`,
    "",
  ].join("\n");
}

/** Pixels per module for a PNG at least `minSize` wide. */
export function pngScale(m: QrMatrix, quiet = QUIET_ZONE, minSize = MIN_PNG_SIZE): number {
  return Math.ceil(minSize / (m.size + 2 * quiet));
}

/** The PNG, drawn pixel by pixel (no SVG rasterising, so no blurred edges), tagged 300 dpi. */
export async function qrPng(m: QrMatrix, quiet = QUIET_ZONE, minSize = MIN_PNG_SIZE): Promise<Buffer> {
  const scale = pngScale(m, quiet, minSize);
  const width = (m.size + 2 * quiet) * scale;
  const [dr, dg, db] = hexRgb(QR_DARK);
  const pixels = Buffer.alloc(width * width * 3, 0xff);
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (!m.dark[r][c]) continue;
      for (let y = (r + quiet) * scale; y < (r + quiet + 1) * scale; y++) {
        for (let x = (c + quiet) * scale; x < (c + quiet + 1) * scale; x++) {
          const i = (y * width + x) * 3;
          pixels[i] = dr;
          pixels[i + 1] = dg;
          pixels[i + 2] = db;
        }
      }
    }
  }
  return sharp(pixels, { raw: { width, height: width, channels: 3 } })
    .withMetadata({ density: 300 })
    .png({ compressionLevel: 9, palette: true, colours: 2 })
    .toBuffer();
}

/** A file name from the address: "https://80th.temro.org/" -> "80th.temro.org", "/events/arts" -> "80th.temro.org-events-arts". */
export function qrFileName(text: string): string {
  const url = new URL(text);
  const rest = `${url.pathname}${url.search}`.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return [url.host.replace(/[^A-Za-z0-9.-]+/g, "-"), rest].filter(Boolean).join("-");
}

function hexRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
