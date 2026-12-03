/**
 * The jubilee route: a smooth curve through fixed waypoints (from the
 * prototype), plus pure geometry so positions along it can be computed
 * without the DOM (the prototype used SVGPathElement#getPointAtLength).
 */

/** World size in SVG units. The route stays inside it; the map extends past it. */
export const WORLD_W = 1600;
export const WORLD_H = 2800;

export interface Point {
  x: number;
  y: number;
}

type Pt = readonly [number, number];

/** Route waypoints, bottom (start) to top (finale). */
const ROUTE_WAYPOINTS: readonly Pt[] = [
  [820, 2650], [560, 2460], [690, 2260], [1080, 2130], [1190, 1910], [900, 1730], [520, 1610], [420, 1390],
  [700, 1210], [1100, 1110], [1230, 890], [990, 710], [630, 610], [480, 430], [760, 270], [900, 160],
];

/** One cubic Bézier segment: start, two control points, end. */
type Cubic = readonly [Pt, Pt, Pt, Pt];

/** Catmull-Rom style smoothing into cubic Béziers (the prototype's `smooth`). */
function smoothSegments(p: readonly Pt[]): Cubic[] {
  const out: Cubic[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i];
    const b = p[i];
    const c = p[i + 1];
    const e = p[i + 2] ?? c;
    out.push([
      b,
      [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6],
      [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6],
      c,
    ]);
  }
  return out;
}

const SEGMENTS = smoothSegments(ROUTE_WAYPOINTS);

/** SVG path data for the route (same string the prototype built). */
export const ROUTE_PATH =
  `M${ROUTE_WAYPOINTS[0][0]},${ROUTE_WAYPOINTS[0][1]}` +
  SEGMENTS.map(([, c1, c2, end]) => `C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${end[0]},${end[1]}`).join("");

function bezier([p0, p1, p2, p3]: Cubic, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    y: a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  };
}

// Arc-length table: densely sampled points with cumulative length.
const SAMPLES_PER_SEGMENT = 256;
const samplePts: Point[] = [bezier(SEGMENTS[0], 0)];
const sampleLen: number[] = [0];
for (const seg of SEGMENTS) {
  for (let i = 1; i <= SAMPLES_PER_SEGMENT; i++) {
    const p = bezier(seg, i / SAMPLES_PER_SEGMENT);
    const prev = samplePts[samplePts.length - 1];
    sampleLen.push(sampleLen[sampleLen.length - 1] + Math.hypot(p.x - prev.x, p.y - prev.y));
    samplePts.push(p);
  }
}

/** Total route length in world units. */
export const ROUTE_LENGTH = sampleLen[sampleLen.length - 1];

/** Point at a fraction (0–1, clamped) of the route's length. */
export function pointAt(fraction: number): Point {
  const target = Math.min(1, Math.max(0, fraction)) * ROUTE_LENGTH;
  // Binary search for the first sample at or beyond target.
  let lo = 0;
  let hi = sampleLen.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sampleLen[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return { ...samplePts[0] };
  const l0 = sampleLen[lo - 1];
  const l1 = sampleLen[lo];
  const t = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
  const a = samplePts[lo - 1];
  const b = samplePts[lo];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Heading at a fraction of the route, in radians clockwise from "up" (for the you-are-here cone). */
export function headingAt(fraction: number): number {
  const here = pointAt(fraction);
  const ahead = pointAt(Math.min(1, fraction + 0.01));
  return Math.atan2(ahead.x - here.x, -(ahead.y - here.y));
}

/** A label placed beside the route, e.g. a month name. */
export interface SideLabel extends Point {
  text: string;
}

/**
 * Place a label 150 units to the side of the route at `fraction`,
 * flipping to the other side if it would leave the world (the prototype's month labels).
 */
export function labelBeside(fraction: number, text: string): SideLabel {
  const a = pointAt(fraction);
  const b = pointAt(Math.min(1, fraction + 0.004));
  let nx = -(b.y - a.y);
  let ny = b.x - a.x;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  const side = a.x + nx * 150 > WORLD_W - 120 || a.x + nx * 150 < 120 ? -1 : 1;
  return { text, x: a.x + nx * 150 * side, y: a.y + ny * 150 * side };
}
