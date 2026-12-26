/**
 * Frame selection for "turn around" measurement videos.
 *
 * Everything in this file is pure (no DOM, no network), so it can be tested hard in Node.
 * The browser-only parts (decoding the video, running the pose model) live in
 * lib/video-extract.ts and feed plain data into these functions.
 */
import type { NamedLandmark } from '@/lib/pose';

// ───────────────────────────── types ─────────────────────────────

export interface FrameStat {
  /** Index of the sampled frame (stable id). */
  id: number;
  /** Time in the video, seconds. */
  t: number;
  /** Pose landmarks (empty if no person was found). */
  landmarks: NamedLandmark[];
  /** Laplacian variance of the body region — higher is sharper. */
  sharpness: number;
  /** Mean luminance 0–1 of the body region. */
  brightness: number;
}

export type ViewKind = 'front' | 'side' | 'back' | 'transition' | 'unknown';

export interface ScoredFrame extends FrameStat {
  /** 0° = facing the camera, 90° = side-on, 180° = back to the camera. */
  yawDeg: number;
  view: ViewKind;
  /** Mean visibility of the key body landmarks, 0–1. */
  visibility: number;
  /** Head and feet in frame, body big enough. */
  framingOk: boolean;
  /** 1 = body barely moving relative to neighbouring frames. */
  stillness: number;
  /** 0–1; combines sharpness, visibility, pose accuracy, stillness, light. */
  quality: number;
}

export interface Selection {
  front: ScoredFrame[];
  side: ScoredFrame[];
  warnings: string[];
}

// ─────────────────────────── small helpers ───────────────────────────

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const deg = (r: number) => (r * 180) / Math.PI;

export function percentile(values: number[], p: number): number {
  const v = values.filter(finite).sort((a, b) => a - b);
  if (v.length === 0) return 0;
  const idx = clamp(p, 0, 1) * (v.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return v[lo] + (v[hi] - v[lo]) * (idx - lo);
}

export const median = (values: number[]) => percentile(values, 0.5);

function lm(ls: NamedLandmark[], name: string): NamedLandmark | undefined {
  const l = ls.find((p) => p.name === name);
  return l && finite(l.x) && finite(l.y) ? l : undefined;
}

// ─────────────────────────── sampling plan ───────────────────────────

export interface PlanOptions {
  maxFrames?: number;
  minGapSeconds?: number;
  /** Skip the very start and end (the user is reaching for / just pressed the button). */
  marginSeconds?: number;
}

/** Times (seconds) to sample, spread evenly. Safe for 0, NaN and Infinity durations. */
export function planSampleTimes(duration: number, opts: PlanOptions = {}): number[] {
  const { maxFrames = 48, minGapSeconds = 0.25, marginSeconds = 0.2 } = opts;
  if (!finite(duration) || duration <= 0) return [];
  const margin = duration > marginSeconds * 4 ? marginSeconds : 0;
  const span = duration - margin * 2;
  if (span <= 0) return [];
  const count = clamp(Math.floor(span / minGapSeconds) + 1, 1, maxFrames);
  if (count === 1) return [margin + span / 2];
  return Array.from({ length: count }, (_, i) => margin + (span * i) / (count - 1));
}

// ─────────────────────── coarse-to-fine scanning ───────────────────────

/** A handful of evenly spread times for the first, rough pass. */
export function planCoarseTimes(duration: number, count = 7, marginSeconds = 0.2): number[] {
  if (!finite(duration) || duration <= 0) return [];
  const margin = duration > marginSeconds * 4 ? marginSeconds : 0;
  const span = duration - margin * 2;
  if (span <= 0) return [];
  const n = clamp(Math.floor(count), 1, 24);
  if (n === 1) return [margin + span / 2];
  return Array.from({ length: n }, (_, i) => margin + (span * i) / (n - 1));
}

export interface RefineOptions {
  /** Time between coarse samples. */
  step: number;
  lo: number;
  hi: number;
  /** Coarse frames closest to each target pose to refine around. */
  perTarget?: number;
  /** New frames added around each of them. */
  newPerFrame?: number;
  existing: number[];
  minGap?: number;
}

/**
 * After the rough pass: where in the video are we closest to facing the camera (0°) and to
 * side-on (90°)? Returns extra times to sample around those moments only.
 */
export function planRefineTimes(coarse: ScoredFrame[], o: RefineOptions): number[] {
  const { step, lo, hi, perTarget = 2, newPerFrame = 2, existing, minGap = 0.15 } = o;
  if (!(step > 0) || !finite(lo) || !finite(hi) || hi <= lo) return [];
  const usable = coarse.filter((f) => f.landmarks.length >= 8 && finite(f.yawDeg) && f.visibility >= 0.3);
  const out: number[] = [];
  for (const target of [0, 90]) {
    const ranked = [...usable].sort((a, b) => Math.abs(a.yawDeg - target) - Math.abs(b.yawDeg - target));
    const chosen: ScoredFrame[] = [];
    for (const f of ranked) {
      if (chosen.every((c) => Math.abs(c.t - f.t) >= step * 1.5)) chosen.push(f);
      if (chosen.length >= perTarget) break;
    }
    for (const c of chosen) {
      for (let i = 0; i < newPerFrame; i++) {
        const offset = (i - (newPerFrame - 1) / 2) * ((2 * step) / (newPerFrame + 1));
        out.push(clamp(c.t + offset, lo, hi));
      }
    }
  }
  const taken = [...existing];
  const result: number[] = [];
  for (const t of out.sort((a, b) => a - b)) {
    if (taken.every((e) => Math.abs(e - t) >= minGap)) {
      taken.push(t);
      result.push(t);
    }
  }
  return result;
}

/** Measures one frame at time t (seek + pose + sharpness). Supplied by the caller. */
export type FrameSampler = (t: number) => Promise<{ landmarks: NamedLandmark[]; sharpness: number; brightness: number }>;

export interface ScanOptions {
  coarse?: number;
  perTarget?: number;
  newPerFrame?: number;
  onProgress?: (done: number, totalEstimate: number) => void;
  shouldStop?: () => boolean;
}

/**
 * Samples a handful of frames across the video, then a few more near the front-facing and
 * side-on moments. Typically ~15 frames instead of scanning every 0.3 s.
 */
export async function adaptiveScan(duration: number, sample: FrameSampler, opts: ScanOptions = {}): Promise<FrameStat[]> {
  const { coarse = 7, perTarget = 2, newPerFrame = 2, onProgress, shouldStop } = opts;
  const coarseTimes = planCoarseTimes(duration, coarse);
  if (coarseTimes.length === 0) return [];
  const totalEstimate = coarseTimes.length + 2 * perTarget * newPerFrame;
  const frames: FrameStat[] = [];
  const take = async (t: number) => {
    if (shouldStop?.()) return;
    const s = await sample(t);
    frames.push({ id: frames.length, t, ...s });
    onProgress?.(frames.length, Math.max(totalEstimate, frames.length));
  };

  for (const t of coarseTimes) await take(t);
  const step = coarseTimes.length > 1 ? coarseTimes[1] - coarseTimes[0] : duration / 2;
  const extra = planRefineTimes(scoreFrames(frames), {
    step,
    lo: coarseTimes[0],
    hi: coarseTimes[coarseTimes.length - 1],
    perTarget,
    newPerFrame,
    existing: frames.map((f) => f.t),
  });
  for (const t of extra) await take(t);

  // Safety net: if the quick pass did not find both a front-facing and a side-on moment
  // (e.g. the person was briefly out of view), scan more densely before giving up.
  const quick = selectCandidates(scoreFrames(frames));
  const sawSomeone = frames.some((f) => f.landmarks.length >= 8);
  if (sawSomeone && (quick.front.length === 0 || quick.side.length === 0)) {
    const fill = planSampleTimes(duration, { maxFrames: 24, minGapSeconds: 0.5 }).filter((t) =>
      frames.every((f) => Math.abs(f.t - t) >= 0.15)
    );
    for (const t of fill) await take(t);
  }
  return frames.sort((a, b) => a.t - b.t);
}

// ─────────────────────── image-quality primitives ───────────────────────

/** Variance of the 3×3 Laplacian of a grayscale image: a standard focus measure. */
export function laplacianVariance(gray: ArrayLike<number>, w: number, h: number): number {
  if (!(w >= 3 && h >= 3) || gray.length < w * h) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      sum += v;
      sumSq += v * v;
      n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return Math.max(0, sumSq / n - mean * mean);
}

/** RGBA → luminance (0–255) plus its mean (0–1). */
export function grayFromRGBA(rgba: ArrayLike<number>, w: number, h: number): { gray: Float32Array; mean: number } {
  const gray = new Float32Array(w * h);
  let total = 0;
  for (let i = 0; i < w * h; i++) {
    const g = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    gray[i] = g;
    total += g;
  }
  return { gray, mean: w * h ? total / (w * h) / 255 : 0 };
}

/** Pixel box around the landmarks (normalised coords → clamped 0–1 box), with a margin. */
export function bodyBox(landmarks: NamedLandmark[], margin = 0.08): { x0: number; y0: number; x1: number; y1: number } | null {
  const pts = landmarks.filter((l) => finite(l.x) && finite(l.y));
  if (pts.length < 4) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = clamp(Math.min(...xs) - margin, 0, 1);
  const x1 = clamp(Math.max(...xs) + margin, 0, 1);
  const y0 = clamp(Math.min(...ys) - margin, 0, 1);
  const y1 = clamp(Math.max(...ys) + margin, 0, 1);
  return x1 - x0 > 0.02 && y1 - y0 > 0.05 ? { x0, y0, x1, y1 } : null;
}

// ───────────────────────────── body angle ─────────────────────────────

const KEY_VIS = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip', 'left_knee', 'right_knee'];

export function keyVisibility(landmarks: NamedLandmark[]): number {
  const vals = KEY_VIS.map((n) => lm(landmarks, n)?.visibility).filter(finite);
  if (vals.length < 4) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Shoulder span relative to torso length — shrinks to ~0 as the body turns side-on. */
export function normalizedSpan(landmarks: NamedLandmark[]): number | null {
  const ls = lm(landmarks, 'left_shoulder');
  const rs = lm(landmarks, 'right_shoulder');
  const lh = lm(landmarks, 'left_hip');
  const rh = lm(landmarks, 'right_hip');
  if (!ls || !rs || !lh || !rh) return null;
  const torso = Math.abs((lh.y + rh.y) / 2 - (ls.y + rs.y) / 2);
  if (torso < 0.03) return null;
  return Math.abs(ls.x - rs.x) / torso;
}

/**
 * Signed shoulder/hip vector in the image plane (x) and depth (z).
 * dx > 0 means the person's left shoulder is on the image's right, i.e. they face the camera.
 */
function bodyVector(landmarks: NamedLandmark[]): { dx: number; dz: number; zOk: boolean } | null {
  const pairs = [
    ['left_shoulder', 'right_shoulder', 1],
    ['left_hip', 'right_hip', 0.7],
  ] as const;
  let dx = 0;
  let dz = 0;
  let w = 0;
  let zOk = true;
  for (const [a, b, weight] of pairs) {
    const L = lm(landmarks, a);
    const R = lm(landmarks, b);
    if (!L || !R) continue;
    dx += (L.x - R.x) * weight;
    if (finite(L.z) && finite(R.z)) dz += (L.z - R.z) * weight;
    else zOk = false;
    w += weight;
  }
  return w === 0 ? null : { dx: dx / w, dz: dz / w, zOk };
}

/**
 * Body yaw in degrees: 0 = facing camera, 90 = side-on, 180 = back to camera.
 *
 * Two cues are blended: how narrow the shoulders look compared with the widest they get in this
 * video (`spanRef`, robust to the camera's scale), and the shoulder depth difference reported by
 * the pose model. Front vs back comes from which side each shoulder appears on.
 */
export function estimateYaw(landmarks: NamedLandmark[], spanRef: number | null): number | null {
  const v = bodyVector(landmarks);
  if (!v) return null;

  const span = normalizedSpan(landmarks);
  let yawAbsSpan: number | null = null;
  if (span !== null && spanRef && spanRef > 0) {
    yawAbsSpan = deg(Math.acos(clamp(span / spanRef, 0, 1)));
  }
  const yawAbsZ = v.zOk ? deg(Math.atan2(Math.abs(v.dz), Math.max(Math.abs(v.dx), 1e-6))) : null;

  let yawAbs: number;
  if (yawAbsSpan !== null && yawAbsZ !== null) yawAbs = 0.65 * yawAbsSpan + 0.35 * Math.min(yawAbsZ, 90);
  else if (yawAbsSpan !== null) yawAbs = yawAbsSpan;
  else if (yawAbsZ !== null) yawAbs = Math.min(yawAbsZ, 90);
  else return null;

  // dx < 0: the person's left shoulder appears on the image's left → their back is to the camera.
  return v.dx >= 0 ? yawAbs : 180 - yawAbs;
}

export function classifyView(yawDeg: number | null, noseVisibility: number): ViewKind {
  if (yawDeg === null) return 'unknown';
  if (yawDeg <= 25) return noseVisibility >= 0.5 ? 'front' : 'unknown';
  if (yawDeg >= 65 && yawDeg <= 115) return 'side';
  if (yawDeg >= 155) return 'back';
  return 'transition';
}

// ───────────────────────────── framing ─────────────────────────────

/** Head and at least one foot inside the frame, body large enough (mirrors checkFullBodyFraming). */
export function framingOk(landmarks: NamedLandmark[]): boolean {
  const nose = lm(landmarks, 'nose');
  const ankles = ['left_ankle', 'right_ankle'].map((n) => lm(landmarks, n)).filter(Boolean) as NamedLandmark[];
  if (!nose || ankles.length === 0) return false;
  if (nose.y < 0.02) return false;
  const lowest = Math.max(...ankles.map((a) => a.y));
  if (lowest > 0.98 || ankles.every((a) => (a.visibility ?? 0) < 0.4)) return false;
  return lowest - nose.y >= 0.4;
}

// ─────────────────────────── sequence scoring ───────────────────────────

/** Body movement between two frames, in torso-lengths. */
function motionBetween(a: NamedLandmark[], b: NamedLandmark[]): number | null {
  const names = ['left_shoulder', 'right_shoulder', 'left_hip', 'right_hip', 'left_ankle', 'right_ankle', 'nose'];
  const ds: number[] = [];
  for (const n of names) {
    const p = lm(a, n);
    const q = lm(b, n);
    if (p && q) ds.push(Math.hypot(p.x - q.x, p.y - q.y));
  }
  if (ds.length < 3) return null;
  const torso = (() => {
    const s = lm(a, 'left_shoulder');
    const h = lm(a, 'left_hip');
    return s && h ? Math.max(Math.abs(h.y - s.y), 0.05) : 0.25;
  })();
  return ds.reduce((x, y) => x + y, 0) / ds.length / torso;
}

export interface ScoreOptions {
  /** Pose accuracy tolerances (degrees). */
  frontTolerance?: number;
  sideTolerance?: number;
}

/** Scores every frame in the sequence. Frames without a detected person get quality 0. */
export function scoreFrames(frames: FrameStat[], _opts: ScoreOptions = {}): ScoredFrame[] {
  const sorted = [...frames].sort((a, b) => a.t - b.t);

  const spans = sorted.map((f) => normalizedSpan(f.landmarks)).filter(finite);
  // The widest the shoulders ever look = facing (or back to) the camera.
  const spanRef = spans.length >= 3 ? percentile(spans, 0.9) : spans.length ? Math.max(...spans) : null;
  const sharpRef = Math.max(percentile(sorted.map((f) => f.sharpness), 0.9), 1e-6);

  return sorted.map((f, i) => {
    const hasBody = f.landmarks.length >= 8;
    const yaw = hasBody ? estimateYaw(f.landmarks, spanRef) : null;
    const nose = lm(f.landmarks, 'nose')?.visibility ?? 0;
    const view = classifyView(yaw, nose);
    const vis = hasBody ? keyVisibility(f.landmarks) : 0;
    const fits = hasBody && framingOk(f.landmarks);

    // Stillness from the nearest neighbours that have a body. Frames are not evenly spaced
    // (coarse-to-fine scanning), so movement is judged per second, not per frame.
    const speeds: number[] = [];
    for (const j of [i - 1, i + 1]) {
      const nb = sorted[j];
      if (nb && nb.landmarks.length >= 8 && hasBody) {
        const m = motionBetween(f.landmarks, nb.landmarks);
        if (m !== null) speeds.push(m / Math.max(Math.abs(nb.t - f.t), 0.1));
      }
    }
    const speed = speeds.length ? Math.max(...speeds) : 0.15;
    const stillness = clamp(1 - speed / 0.4, 0, 1);

    const sharpRel = clamp(f.sharpness / sharpRef, 0, 1.2) / 1.2;
    const lightOk = f.brightness >= 0.18 && f.brightness <= 0.88 ? 1 : 0.4;

    const yawErr = yaw === null ? 90 : Math.min(Math.abs(yaw), Math.abs(Math.abs(yaw) - 90));
    const poseAccuracy = clamp(1 - yawErr / 25, 0, 1);

    const quality = hasBody
      ? clamp(0.34 * sharpRel + 0.22 * vis + 0.2 * poseAccuracy + 0.14 * stillness + 0.1 * lightOk, 0, 1)
      : 0;

    return {
      ...f,
      yawDeg: yaw ?? NaN,
      view,
      visibility: vis,
      framingOk: fits,
      stillness,
      quality,
    };
  });
}

// ─────────────────────────── candidate selection ───────────────────────────

export interface SelectOptions {
  perView?: number;
  /** Candidates must be at least this far apart in time (avoids near-duplicates). */
  minSeparationSeconds?: number;
  minVisibility?: number;
}

function topDiverse(pool: ScoredFrame[], k: number, minSep: number): ScoredFrame[] {
  const out: ScoredFrame[] = [];
  for (const f of [...pool].sort((a, b) => b.quality - a.quality)) {
    if (out.every((o) => Math.abs(o.t - f.t) >= minSep)) out.push(f);
    if (out.length >= k) break;
  }
  return out;
}

/** Best front-facing and side-on candidates, best first. */
export function selectCandidates(scored: ScoredFrame[], opts: SelectOptions = {}): Selection {
  const { perView = 4, minSeparationSeconds = 0.4, minVisibility = 0.5 } = opts;
  const warnings: string[] = [];
  const usable = scored.filter((f) => f.quality > 0 && f.framingOk && f.visibility >= minVisibility && finite(f.yawDeg));

  let frontPool = usable.filter((f) => f.view === 'front');
  let sidePool = usable.filter((f) => f.view === 'side');

  // Relaxed fall-backs, so a slightly imperfect video still yields something to work with.
  if (frontPool.length === 0) {
    frontPool = usable.filter((f) => f.yawDeg <= 35 && (f.landmarks.find((l) => l.name === 'nose')?.visibility ?? 0) >= 0.35);
    if (frontPool.length) warnings.push('We could not find a perfectly front-facing moment, so we used the closest one.');
  }
  if (sidePool.length === 0) {
    sidePool = usable.filter((f) => f.yawDeg >= 55 && f.yawDeg <= 125);
    if (sidePool.length) warnings.push('We could not find a perfectly side-on moment, so we used the closest one.');
  }

  const front = topDiverse(frontPool, perView, minSeparationSeconds);
  const side = topDiverse(sidePool, perView, minSeparationSeconds);

  const withBody = scored.filter((f) => f.landmarks.length >= 8);
  const badFraming = withBody.filter((f) => !f.framingOk).length;
  const lostMostly = scored.length > 0 && withBody.length / scored.length < 0.5;
  // Say what is actually wrong: out of frame is fixed by stepping back, not by turning differently.
  const framingIsTheProblem = withBody.length > 0 && badFraming / withBody.length > 0.5;
  if (lostMostly) warnings.push('We lost sight of you in much of the video. Make sure your whole body stays in frame.');
  if (framingIsTheProblem) {
    warnings.push('Your head or feet kept leaving the frame. Step back 2–3 m so your whole body fits.');
  } else {
    if (front.length === 0) warnings.push('No clear front-facing frame was found. Start the video facing the camera.');
    if (side.length === 0) warnings.push('No clear side-on frame was found. Turn all the way sideways, slowly.');
  }

  return { front, side, warnings };
}

// ─────────────────────────── Gemini pick parsing ───────────────────────────

export interface GeminiPick {
  front: string[];
  side: string[];
  issues: string[];
}

/** Accepts clean JSON, fenced JSON, or JSON buried in prose. Returns null if nothing usable. */
export function parseFramePick(raw: unknown, validIds: { front: string[]; side: string[] }): GeminiPick | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      obj = JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;

  const clean = (list: unknown, allowed: string[]) => {
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of list) {
      const id = String(item).trim().toUpperCase();
      if (allowed.includes(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  };
  const issues = Array.isArray(o.issues)
    ? o.issues.filter((s): s is string => typeof s === 'string').map((s) => s.trim().slice(0, 200)).filter(Boolean).slice(0, 5)
    : [];

  const front = clean(o.front, validIds.front);
  const side = clean(o.side, validIds.side);
  if (front.length === 0 && side.length === 0) return null;
  return { front, side, issues };
}

/**
 * Merges Gemini's ranking into the local shortlist: Gemini's choices first (in its order),
 * then the remaining local candidates by quality.
 */
export function applyPick<T extends { id: number }>(local: T[], pickedLabels: string[], labelOf: (c: T) => string): T[] {
  const byLabel = new Map(local.map((c) => [labelOf(c), c]));
  const first = pickedLabels.map((l) => byLabel.get(l)).filter(Boolean) as T[];
  const rest = local.filter((c) => !first.includes(c));
  return [...first, ...rest];
}

// ─────────────────────────── consensus ───────────────────────────

export interface Consensus {
  values: Record<string, number>;
  /** Per-measurement spread, (p90 − p10) / median, as a fraction. */
  spread: Record<string, number>;
  /** Largest spread among the main girths — the headline "how much do the pairs disagree". */
  maxGirthSpread: number;
  sets: number;
}

const GIRTHS = ['chest', 'waist', 'hip', 'thigh', 'neck'];

/** Median of several measurement sets, with disagreement per field. Drops non-finite values. */
export function consensusMeasurements(sets: Record<string, number>[]): Consensus | null {
  const valid = sets.filter((s) => s && Object.values(s).some(finite));
  if (valid.length === 0) return null;
  const keys = Array.from(new Set(valid.flatMap((s) => Object.keys(s))));
  const values: Record<string, number> = {};
  const spread: Record<string, number> = {};
  for (const k of keys) {
    const vs = valid.map((s) => s[k]).filter((v): v is number => finite(v) && v > 0);
    if (vs.length === 0) continue;
    const m = median(vs);
    values[k] = Math.round(m * 10) / 10;
    spread[k] = vs.length >= 2 && m > 0 ? (percentile(vs, 0.9) - percentile(vs, 0.1)) / m : 0;
  }
  const girthSpreads = GIRTHS.map((g) => spread[g]).filter(finite);
  return { values, spread, maxGirthSpread: girthSpreads.length ? Math.max(...girthSpreads) : 0, sets: valid.length };
}

/** Human-readable agreement level for the review screen. */
export function agreementNote(c: Consensus): { level: 'high' | 'medium' | 'low'; text: string } | null {
  if (c.sets < 2) return null;
  const pct = Math.round(c.maxGirthSpread * 100);
  if (c.maxGirthSpread <= 0.04) return { level: 'high', text: `${c.sets} frame pairs agree within ${Math.max(pct, 1)}%.` };
  if (c.maxGirthSpread <= 0.08) return { level: 'medium', text: `${c.sets} frame pairs agree within ${pct}%.` };
  return { level: 'low', text: `Frame pairs disagree by up to ${pct}% — a retake will be more accurate.` };
}
