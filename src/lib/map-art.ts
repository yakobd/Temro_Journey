/**
 * The stylised street map, drawn exactly as in reference/prototype.html:
 * a seeded grid of city blocks and parks, white streets, a river, two lakes
 * and yellow arterials. The route itself is in route.ts.
 *
 * Everything here is deterministic (fixed seed), so server and client render
 * the same SVG.
 */

import { WORLD_H, WORLD_W } from "./route";

/** Arterial roads (drawn yellow). */
const ARTERIALS =
  "M-700,860C-300,940 -200,880 -60,900C400,980 900,760 1700,860S2100,900 2300,880M200,3400C320,2300 140,1900 300,1200S260,300 380,-60S420,-400 400,-700M2300,2150C2000,2120 1800,2080 1700,2100C1300,2000 1100,2400 700,2300";

const RIVER =
  "M-700,1500C-200,1420 0,1400 -100,1460C300,1380 500,1560 820,1420S1300,1250 1700,1330S2100,1400 2300,1360";

/** Background map (everything under the route) as SVG markup. */
function drawBackground(): string {
  let seed = 80;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  let s = '<rect x="-2000" y="-2000" width="5600" height="6800" fill="var(--land)"/>';
  const G = 140;
  for (let gx = -560; gx < WORLD_W + 560; gx += G) {
    for (let gy = -560; gy < WORLD_H + 560; gy += G) {
      const x = gx + 9;
      const y = gy + 9;
      const w = G - 18;
      const h = G - 18;
      const r = rnd();
      if (r < 0.12) {
        s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="var(--park)"/>`;
        for (let k = 0; k < 5; k++) {
          s += `<circle cx="${x + 12 + rnd() * (w - 24)}" cy="${y + 12 + rnd() * (h - 24)}" r="${7 + rnd() * 7}" fill="var(--tree)"/>`;
        }
        continue;
      }
      s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="var(--block)"/>`;
      const n = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < n; k++) {
        const bw = 22 + rnd() * 34;
        const bh = 20 + rnd() * 34;
        s += `<rect x="${x + 6 + rnd() * (w - bw - 12)}" y="${y + 6 + rnd() * (h - bh - 12)}" width="${bw}" height="${bh}" rx="2" fill="var(--bldg)"/>`;
      }
    }
  }

  let grid = "";
  for (let gx = -560; gx <= WORLD_W + 560; gx += G) grid += `M${gx},-600V${WORLD_H + 600}`;
  for (let gy = -560; gy <= WORLD_H + 560; gy += G) grid += `M-600,${gy}H${WORLD_W + 600}`;
  s += `<path d="${grid}" stroke="var(--roadc)" stroke-width="20" fill="none"/><path d="${grid}" stroke="var(--road)" stroke-width="15" fill="none"/>`;

  s += `<path d="${RIVER}" stroke="var(--water)" stroke-width="78" fill="none" stroke-linecap="round"/><ellipse cx="300" cy="520" rx="170" ry="105" fill="var(--water)"/><ellipse cx="1300" cy="2420" rx="120" ry="80" fill="var(--water)"/>`;
  s += `<path d="${ARTERIALS}" stroke="var(--artc)" stroke-width="30" fill="none"/><path d="${ARTERIALS}" stroke="var(--art)" stroke-width="24" fill="none"/>`;
  return s;
}

export const MAP_BACKGROUND_SVG = drawBackground();
