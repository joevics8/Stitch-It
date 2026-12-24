export interface Point { x: number; y: number }
export type ReferenceId = 'a4' | 'naira' | 'cd' | 'atm';
export type Hold = 'upright' | 'diagonal';

/** `spanCm` is the length between the two points the user marks. */
export const REFERENCES: Record<ReferenceId, { label: string; mark: string; spanCm: number; longSideCm?: number }> = {
  a4: { label: 'A4 paper (best)', mark: 'two opposite corners', spanCm: Math.hypot(21, 29.7), longSideCm: 29.7 },
  naira: { label: '₦100 – ₦1000 note', mark: 'two opposite corners', spanCm: Math.hypot(15.1, 7.8), longSideCm: 15.1 },
  cd: { label: 'CD / DVD (rough)', mark: 'the two widest edges, through the centre', spanCm: 12 },
  atm: { label: 'ATM card (rough)', mark: 'two opposite corners', spanCm: Math.hypot(8.56, 5.398), longSideCm: 8.56 },
};

/** The real length between the two marked points, and what to tell people to mark. */
export function referenceSpan(ref: ReferenceId, hold: Hold) {
  const r = REFERENCES[ref];
  return hold === 'upright' && r.longSideCm
    ? { cm: r.longSideCm, mark: 'the top and bottom ends of one long edge' }
    : { cm: r.spanCm, mark: r.mark };
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export interface HeightPoints { refA: Point; refB: Point; head: Point; feet: Point }

export interface HeightEstimate { heightCm: number; errorCm: number; refPixels: number }

/** How far off a careful tap usually is, in photo pixels. */
const TAP_ERROR_PX = 3;

/**
 * Points are in photo pixels. Height is the vertical head-to-heel span (standing
 * upright), scaled by the reference. Returns null if the result isn't a human height.
 */
export function estimateHeight(p: HeightPoints, ref: ReferenceId, hold: Hold = 'diagonal'): HeightEstimate | null {
  const refPixels = distance(p.refA, p.refB);
  const bodyPixels = p.feet.y - p.head.y;
  if (!(refPixels > 0) || !(bodyPixels > 0)) return null;
  const heightCm = (bodyPixels / refPixels) * referenceSpan(ref, hold).cm;
  if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 230) return null;
  // Tap error on the small reference dominates; 1% covers posture and lens.
  const relative = Math.hypot((Math.SQRT2 * TAP_ERROR_PX) / refPixels, 0.01);
  return {
    heightCm: Math.round(heightCm * 10) / 10,
    errorCm: Math.max(1, Math.round(heightCm * relative)),
    refPixels,
  };
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface AiPoints { usable: boolean; issue?: string; refA: Point; refB: Point; head: Point; feet: Point }

const POINT_KEYS = ['refA', 'refB', 'head', 'feet'] as const;

/** Median of several model runs. Drops unusable or out-of-range ones. Coordinates are 0-1. */
export function combineAiRuns(runs: AiPoints[]): AiPoints | null {
  const inRange = (p?: Point) => !!p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  const good = runs.filter((r) => r && r.usable && POINT_KEYS.every((k) => inRange(r[k])));
  if (good.length === 0 || good.length * 2 < runs.length) return null;
  // The two ends of the reference may come back in either order: sort left to right.
  const ordered = good.map((r) => (r.refA.x <= r.refB.x ? r : { ...r, refA: r.refB, refB: r.refA }));
  const out = { usable: true } as AiPoints;
  for (const k of POINT_KEYS) out[k] = { x: median(ordered.map((r) => r[k].x)), y: median(ordered.map((r) => r[k].y)) };
  return out;
}
