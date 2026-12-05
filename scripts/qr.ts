/**
 * QR code for the flyer: writes qr/<name>.png (high resolution, 300 dpi) and
 * qr/<name>.svg (for the designer) for a web address. qr/ is git-ignored.
 *
 *   npm run qr -- https://80th.temro.org/
 *   npm run qr https://80th.temro.org/      (same, works in PowerShell too)
 *
 * Scan the PNG with a phone before sending the flyer to print.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { QUIET_ZONE, pngScale, qrFileName, qrMatrix, qrPng, qrSvg } from "./qr-code";

async function main() {
  const input = process.argv.slice(2).find((a) => a !== "--");
  if (!input) {
    console.error("Usage: npm run qr -- <url>   e.g. npm run qr -- https://80th.temro.org/");
    process.exit(1);
  }
  const m = qrMatrix(input);
  const dir = path.resolve("qr");
  await mkdir(dir, { recursive: true });
  const base = path.join(dir, qrFileName(m.text));
  const png = await qrPng(m);
  await writeFile(`${base}.png`, png);
  await writeFile(`${base}.svg`, qrSvg(m));

  const width = (m.size + 2 * QUIET_ZONE) * pngScale(m);
  console.log(`QR code for ${m.text}`);
  console.log(`  ${m.size}×${m.size} modules + ${QUIET_ZONE} modules of white on each side`);
  console.log(`  ${base}.png  (${width}×${width} px, ${(width / 300 * 2.54).toFixed(1)} cm at 300 dpi, ${Math.round(png.length / 1024)} KB)`);
  console.log(`  ${base}.svg  (vector, any size)`);
  console.log("Scan the PNG with a phone before printing. On the flyer, keep it at least 2.5 cm wide and keep the white border.");
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
