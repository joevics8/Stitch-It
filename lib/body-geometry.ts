import type { NamedLandmark } from '@/lib/pose';

/** Binary person mask (1 = body) at the analysed image's resolution. */
export interface Silhouette {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface BodyView {
  landmarks: NamedLandmark[];
  silhouette: Silhouette;
}

const lm = (ls: NamedLandmark[], name: string) => ls.find((l) => l.name === name);

/** Longest contiguous run in a row that contains (or is nearest to) cx. */
function runAt(sil: Silhouette, y: number, cx: number): { left: number; right: number } | null {
  const yy = Math.max(0, Math.min(sil.height - 1, Math.round(y)));
  const row = yy * sil.width;
  const runs: { left: number; right: number }[] = [];
  let start = -1;
  for (let x = 0; x < sil.width; x++) {
    const on = sil.data[row + x] === 1;
    if (on && start < 0) start = x;
    if ((!on || x === sil.width - 1) && start >= 0) {
      runs.push({ left: start, right: on ? x : x - 1 });
      start = -1;
    }
  }
  if (runs.length === 0) return null;
  const containing = runs.find((r) => cx >= r.left && cx <= r.right);
  if (containing) return containing;
  return runs.reduce((best, r) => {
    const d = (a: { left: number; right: number }) => Math.min(Math.abs(a.left - cx), Math.abs(a.right - cx));
    return d(r) < d(best) ? r : best;
  });
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** Body width in px at row y, median over neighbouring rows to ignore edge noise. */
function widthAt(sil: Silhouette, y: number, cx: number): number {
  const ws: number[] = [];
  for (let dy = -3; dy <= 3; dy++) {
    const r = runAt(sil, y + dy, cx);
    if (r) ws.push(r.right - r.left + 1);
  }
  return median(ws);
}

/** Full extent (leftmost to rightmost) of all runs within maxSpan px of cx — both legs together. */
function spanAt(sil: Silhouette, y: number, cx: number, maxSpan: number): number {
  const yy = Math.max(0, Math.min(sil.height - 1, Math.round(y)));
  let min = Infinity;
  let max = -Infinity;
  const lo = Math.max(0, Math.floor(cx - maxSpan));
  const hi = Math.min(sil.width - 1, Math.ceil(cx + maxSpan));
  for (let x = lo; x <= hi; x++) {
    if (sil.data[yy * sil.width + x] === 1) {
      if (x < min) min = x;
      if (x > max) max = x;
    }
  }
  return max >= min ? max - min + 1 : 0;
}

/** Top-of-head and sole rows of the silhouette. */
function extent(sil: Silhouette): { top: number; bottom: number } | null {
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < sil.height; y++) {
    let c = 0;
    for (let x = 0; x < sil.width && c < 3; x++) if (sil.data[y * sil.width + x] === 1) c++;
    if (c >= 3) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  return top >= 0 && bottom > top ? { top, bottom } : null;
}

/** Ramanujan approximation for an ellipse with full axes w and d. */
function ellipse(w: number, d: number): number {
  const a = w / 2;
  const b = d / 2;
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

interface ViewFrame {
  sil: Silhouette;
  top: number;
  bottom: number;
  cx: number;
  yNose: number;
  yShoulder: number;
  yHip: number;
  yAnkle: number;
  cmPerPx: number;
}

function frame(view: BodyView, heightCm: number): ViewFrame | null {
  const ext = extent(view.silhouette);
  if (!ext) return null;
  const { landmarks: ls, silhouette: sil } = view;
  const W = sil.width;
  const H = sil.height;
  const nose = lm(ls, 'nose');
  const sh = ['left_shoulder', 'right_shoulder'].map((n) => lm(ls, n));
  const hp = ['left_hip', 'right_hip'].map((n) => lm(ls, n));
  const an = ['left_ankle', 'right_ankle'].map((n) => lm(ls, n));
  if (!nose || sh.some((x) => !x) || hp.some((x) => !x) || an.some((x) => !x)) return null;
  const avg = (a: (NamedLandmark | undefined)[], k: 'x' | 'y') => a.reduce((s, p) => s + p![k], 0) / a.length;
  return {
    sil,
    top: ext.top,
    bottom: ext.bottom,
    cx: ((avg(sh, 'x') + avg(hp, 'x')) / 2) * W,
    yNose: nose.y * H,
    yShoulder: avg(sh, 'y') * H,
    yHip: avg(hp, 'y') * H,
    yAnkle: avg(an, 'y') * H,
    cmPerPx: heightCm / (ext.bottom - ext.top),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Measures from the silhouette instead of guessing: scale is head-top to sole
 * of the person's own mask, widths come from the front mask and depths from
 * the side mask at matching body-proportion rows, joined as ellipses.
 * Returns cm values, or null if either view lacks what's needed.
 */
export function computeGeometricMeasurements(
  front: BodyView,
  side: BodyView,
  heightCm: number
): Record<string, number> | null {
  const F = frame(front, heightCm);
  const S = frame(side, heightCm);
  if (!F || !S) return null;

  const torsoF = F.yHip - F.yShoulder;
  const legF = F.yAnkle - F.yHip;
  if (torsoF <= 0 || legF <= 0) return null;

  // Row at fraction t of the shoulder→hip span, in each view's own proportions.
  const torsoRow = (v: ViewFrame, t: number) => v.yShoulder + t * (v.yHip - v.yShoulder);
  const hipRow = (v: ViewFrame, t: number) => v.yHip + t * (v.yAnkle - v.yHip);
  const neckRow = (v: ViewFrame, t: number) => v.yNose + t * (v.yShoulder - v.yNose);

  const scan = (
    rowFn: (v: ViewFrame, t: number) => number,
    from: number,
    to: number,
    pick: 'min' | 'max'
  ) => {
    let bestT = from;
    let bestW = pick === 'min' ? Infinity : -Infinity;
    for (let i = 0; i <= 12; i++) {
      const t = from + ((to - from) * i) / 12;
      const w = widthAt(F.sil, rowFn(F, t), F.cx);
      if (w > 0 && (pick === 'min' ? w < bestW : w > bestW)) {
        bestW = w;
        bestT = t;
      }
    }
    return { t: bestT, w: bestW };
  };

  const girth = (rowFn: typeof torsoRow, t: number, frontW: number) => {
    const depth = widthAt(S.sil, rowFn(S, t), S.cx);
    return ellipse(frontW * F.cmPerPx, depth * S.cmPerPx);
  };

  const out: Record<string, number> = {};

  // Shoulder width — joint to joint in the front view.
  const ls = lm(front.landmarks, 'left_shoulder')!;
  const rs = lm(front.landmarks, 'right_shoulder')!;
  const W = F.sil.width;
  const Hh = F.sil.height;
  out.shoulder_width = Math.hypot((ls.x - rs.x) * W, (ls.y - rs.y) * Hh) * F.cmPerPx;

  // Chest at a fixed armpit-level fraction; waist = narrowest; hip = fullest.
  const chestT = 0.22;
  const chestW = widthAt(F.sil, torsoRow(F, chestT), F.cx);
  out.chest = girth(torsoRow, chestT, chestW);

  const waist = scan(torsoRow, 0.45, 0.75, 'min');
  out.waist = girth(torsoRow, waist.t, waist.w);

  const hip = scan(hipRow, 0.02, 0.2, 'max');
  out.hip = girth(hipRow, hip.t, hip.w);

  // Neck: narrowest point between nose and shoulder line.
  const neck = scan(neckRow, 0.45, 0.85, 'min');
  const neckDepthRows = [0.45, 0.55, 0.65, 0.75, 0.85].map((t) => widthAt(S.sil, neckRow(S, t), S.cx)).filter((x) => x > 0);
  const neckDepth = neckDepthRows.length ? Math.min(...neckDepthRows) : 0;
  out.neck = ellipse(neck.w * F.cmPerPx, neckDepth * S.cmPerPx);

  // Sleeve: shoulder → elbow → wrist along the more clearly visible arm.
  const arm = (side: 'left' | 'right') => {
    const s = lm(front.landmarks, `${side}_shoulder`)!;
    const e = lm(front.landmarks, `${side}_elbow`);
    const w = lm(front.landmarks, `${side}_wrist`);
    if (!e || !w) return null;
    const d = (a: NamedLandmark, b: NamedLandmark) => Math.hypot((a.x - b.x) * W, (a.y - b.y) * Hh);
    return { len: (d(s, e) + d(e, w)) * F.cmPerPx, vis: Math.min(s.visibility, e.visibility, w.visibility) };
  };
  const arms = [arm('left'), arm('right')].filter(Boolean) as { len: number; vis: number }[];
  if (arms.length) out.sleeve_length = arms.reduce((a, b) => (b.vis > a.vis ? b : a)).len;

  // Legs: crotch sits ~14% of the hip→ankle span below the hip joint.
  const crotchY = F.yHip + 0.143 * legF;
  out.inseam = (F.bottom - crotchY) * F.cmPerPx;
  out.rise = (crotchY - torsoRow(F, waist.t)) * F.cmPerPx;
  out.trouser_length = (F.bottom - torsoRow(F, waist.t)) * F.cmPerPx - 3;

  // Thigh just below the crotch: both legs' extent halved for one leg, side depth for the other axis.
  const thighYF = crotchY + 0.045 * (F.bottom - F.top);
  const thighYS = S.yHip + 0.143 * (S.yAnkle - S.yHip) + 0.045 * (S.bottom - S.top);
  const legsSpan = spanAt(F.sil, thighYF, F.cx, hip.w);
  const oneLegW = legsSpan / 2;
  const thighDepth = widthAt(S.sil, thighYS, S.cx);
  if (oneLegW > 0 && thighDepth > 0) out.thigh = ellipse(oneLegW * F.cmPerPx, thighDepth * S.cmPerPx);

  // Armhole has no clean silhouette landmark — estimated from chest proportion.
  out.arm_hole = out.chest * 0.43;

  for (const k of Object.keys(out)) {
    if (!Number.isFinite(out[k]) || out[k] <= 0) return null;
    out[k] = round1(out[k]);
  }
  return out;
}
