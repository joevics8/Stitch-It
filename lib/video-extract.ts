'use client';

/**
 * Turns a "turn around" video into the same inputs the photo flow produces:
 * a front shot, a side shot and silhouette-based measurements.
 *
 * Browser-only glue. The decisions (which frames are good, how they agree) are in
 * lib/video-frames.ts, which is pure and unit-tested.
 */
import {
  assessCaptureQuality,
  checkPosePair,
  detectBody,
  detectLandmarksFast,
  type NamedLandmark,
} from '@/lib/pose';
import { autoLighten } from '@/lib/lighting';
import { rectifyTilt, type Silhouette, type TiltMeta } from '@/lib/tilt';
import { computeGeometricMeasurements } from '@/lib/body-geometry';
import {
  agreementNote,
  applyPick,
  bodyBox,
  consensusMeasurements,
  grayFromRGBA,
  laplacianVariance,
  adaptiveScan,
  parseFramePick,
  scoreFrames,
  selectCandidates,
  type FrameStat,
  type ScoredFrame,
} from '@/lib/video-frames';

export interface VideoShot {
  /** Image sent for measurement (tilt-corrected when a correction was applied). */
  dataUrl: string;
  /** What was actually in the video, for the review screen. */
  previewUrl: string;
  landmarks: NamedLandmark[];
  hasCriticalIssue: boolean;
}

export interface Progress {
  label: string;
  /** 0–100 */
  pct: number;
}

export interface VideoAnalysis {
  front: VideoShot;
  side: VideoShot;
  geometric: Record<string, number> | null;
  notes: string[];
  agreement: { level: 'high' | 'medium' | 'low'; text: string } | null;
  /** Other good frames, best first, so the user can swap one in. */
  alternatives: { front: VideoShot[]; side: VideoShot[] };
  stats: { sampled: number; withBody: number; pairs: number; usedGemini: boolean };
}

export type VideoErrorCode = 'unsupported' | 'too_short' | 'no_person' | 'no_front' | 'no_side' | 'aborted' | 'failed';

export class VideoAnalysisError extends Error {
  constructor(message: string, public code: VideoErrorCode) {
    super(message);
  }
}

export interface AnalyzeOptions {
  heightCm: number;
  meta?: TiltMeta;
  /** Recorded length in seconds, used if the browser can't read the duration (MediaRecorder WebM). */
  durationHint?: number;
  onProgress?: (p: Progress) => void;
  signal?: AbortSignal;
}

// ───────────────────────────── video decoding ─────────────────────────────

/** Resolves on `event`; rejects on a media `error` (e.g. an undecodable codec) or after `ms`. */
const once = (el: HTMLElement, event: string, ms: number) =>
  new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(t);
      el.removeEventListener(event, onEvent);
      el.removeEventListener('error', onError);
    };
    const t = setTimeout(() => {
      cleanup();
      reject(new VideoAnalysisError('Reading the video took too long. Try a shorter clip.', 'unsupported'));
    }, ms);
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new VideoAnalysisError(UNREADABLE, 'unsupported'));
    };
    el.addEventListener(event, onEvent, { once: true });
    el.addEventListener('error', onError, { once: true });
  });

const UNREADABLE =
  'Your browser can’t read this video (some phone videos use a format browsers don’t support). Try recording inside the app, or choose an MP4 video.';

async function loadVideo(blob: Blob, durationHint?: number): Promise<{ video: HTMLVideoElement; duration: number; url: string }> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  // Some mobile browsers only load and seek media that is attached to the page.
  video.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(video);
  const fail = (e: unknown): never => {
    URL.revokeObjectURL(url);
    video.remove();
    throw e;
  };
  video.src = url;
  try {
    await once(video, 'loadedmetadata', 15000);
  } catch (e) {
    fail(e instanceof VideoAnalysisError ? e : new VideoAnalysisError(UNREADABLE, 'unsupported'));
  }
  // MediaRecorder WebM files report Infinity until the end has been visited.
  if (!Number.isFinite(video.duration)) {
    try {
      video.currentTime = 1e7;
      await once(video, 'seeked', 8000).catch(() => once(video, 'timeupdate', 3000));
      video.currentTime = 0;
      await once(video, 'seeked', 5000);
    } catch {
      /* fall through to the hint */
    }
  }
  let duration = Number.isFinite(video.duration) ? video.duration : durationHint ?? 0;
  if (!Number.isFinite(duration) || duration <= 0) fail(new VideoAnalysisError('We couldn’t read the length of this video.', 'unsupported'));
  duration = Math.min(duration, 45); // a turning video never needs more
  if (!video.videoWidth || !video.videoHeight) fail(new VideoAnalysisError(UNREADABLE, 'unsupported'));
  return { video, duration, url };
}

async function seekTo(video: HTMLVideoElement, t: number): Promise<void> {
  if (Math.abs(video.currentTime - t) > 0.001) {
    const seeked = once(video, 'seeked', 6000);
    video.currentTime = t;
    await seeked;
  }
  // Give the decoder a frame to present (Safari draws the previous frame otherwise).
  await new Promise<void>((r) => requestAnimationFrame(() => r()));
}

function drawFrame(video: HTMLVideoElement, maxLongSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxLongSide / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new VideoAnalysisError('Could not read video frames.', 'failed');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Focus and brightness measured on the body region only (a textured wall would fool a whole-frame measure). */
function regionStats(canvas: HTMLCanvasElement, landmarks: NamedLandmark[]): { sharpness: number; brightness: number } {
  const box = bodyBox(landmarks) ?? { x0: 0.2, y0: 0.05, x1: 0.8, y1: 0.95 };
  const sx = Math.floor(box.x0 * canvas.width);
  const sy = Math.floor(box.y0 * canvas.height);
  const sw = Math.max(8, Math.floor((box.x1 - box.x0) * canvas.width));
  const sh = Math.max(8, Math.floor((box.y1 - box.y0) * canvas.height));
  const k = Math.min(1, 192 / Math.max(sw, sh));
  const w = Math.max(8, Math.round(sw * k));
  const h = Math.max(8, Math.round(sh * k));
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { sharpness: 0, brightness: 0.5 };
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, w, h);
  const { gray, mean } = grayFromRGBA(ctx.getImageData(0, 0, w, h).data, w, h);
  return { sharpness: laplacianVariance(gray, w, h), brightness: mean };
}

function thumbnail(canvas: HTMLCanvasElement, longSide = 320): string {
  const scale = Math.min(1, longSide / Math.max(canvas.width, canvas.height));
  const t = document.createElement('canvas');
  t.width = Math.round(canvas.width * scale);
  t.height = Math.round(canvas.height * scale);
  t.getContext('2d')?.drawImage(canvas, 0, 0, t.width, t.height);
  return t.toDataURL('image/jpeg', 0.7);
}

// ───────────────────────────── Gemini frame pick ─────────────────────────────

async function askGemini(
  items: { label: string; canvas: HTMLCanvasElement; yawDeg: number }[],
  signal?: AbortSignal
): Promise<ReturnType<typeof parseFramePick>> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
    const res = await fetch('/api/measure/frames', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        candidates: items.map((i) => ({ id: i.label, yawDeg: Math.round(i.yawDeg), image: thumbnail(i.canvas) })),
      }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { front?: string[]; side?: string[]; issues?: string[] };
    return parseFramePick(JSON.stringify(data), {
      front: items.filter((i) => i.label.startsWith('F')).map((i) => i.label),
      side: items.filter((i) => i.label.startsWith('S')).map((i) => i.label),
    });
  } catch {
    return null; // Gemini is a bonus: the local ranking is already good
  }
}

// ───────────────────────────── main entry ─────────────────────────────

interface Processed {
  scored: ScoredFrame;
  landmarks: NamedLandmark[];
  silhouette: Silhouette | null;
  rectifiedUrl: string;
  previewUrl: string;
  tiltNote?: string;
  lightNote?: string;
}

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new VideoAnalysisError('Cancelled', 'aborted');
}

export async function analyzeVideo(blob: Blob, opts: AnalyzeOptions): Promise<VideoAnalysis> {
  const { heightCm, meta, onProgress, signal } = opts;
  const report = (label: string, pct: number) => onProgress?.({ label, pct: Math.max(0, Math.min(100, Math.round(pct))) });

  report('Opening your video…', 2);
  const { video, duration, url } = await loadVideo(blob, opts.durationHint);
  try {
    if (duration < 4) {
      throw new VideoAnalysisError('That video is too short. Record at least 10 seconds while you turn slowly.', 'too_short');
    }

    // ── Pass 1: a quick look at ~7 spread-out frames, then a few more only near the
    //    front-facing and side-on moments (≈15 frames instead of scanning every 0.3 s) ──
    const stats: FrameStat[] = await adaptiveScan(
      duration,
      async (t) => {
        await seekTo(video, t);
        const canvas = drawFrame(video, 640);
        const landmarks = await detectLandmarksFast(canvas);
        const { sharpness, brightness } = landmarks.length ? regionStats(canvas, landmarks) : { sharpness: 0, brightness: 0.5 };
        return { landmarks, sharpness, brightness };
      },
      {
        shouldStop: () => !!signal?.aborted,
        onProgress: (done, total) => report(`Looking at the video (${done}/${total})…`, 5 + (done / total) * 55),
      }
    );
    checkAbort(signal);

    const scored = scoreFrames(stats);
    const withBody = scored.filter((f) => f.landmarks.length >= 8).length;
    if (withBody === 0) {
      throw new VideoAnalysisError('We couldn’t find you in the video. Stand 2–3 m back in good light, with your whole body in view.', 'no_person');
    }
    const selection = selectCandidates(scored, { perView: 4 });
    const notes: string[] = [...selection.warnings];
    if (selection.front.length === 0) throw new VideoAnalysisError(selection.warnings.join(' ') || 'No clear front-facing frame was found.', 'no_front');
    if (selection.side.length === 0) throw new VideoAnalysisError(selection.warnings.join(' ') || 'No clear side-on frame was found.', 'no_side');

    // ── Pass 2: re-grab the shortlisted frames at full quality ──
    report('Picking the best frames…', 64);
    const grab = async (f: ScoredFrame) => {
      checkAbort(signal);
      await seekTo(video, f.t);
      return drawFrame(video, 1280);
    };
    const frontShort = selection.front;
    const sideShort = selection.side;
    const grabbed = new Map<number, HTMLCanvasElement>();
    for (const f of [...frontShort, ...sideShort]) grabbed.set(f.id, await grab(f));

    // ── Gemini confirms the best of the shortlist (optional) ──
    const labelF = new Map(frontShort.map((f, i) => [f.id, `F${i + 1}`]));
    const labelS = new Map(sideShort.map((f, i) => [f.id, `S${i + 1}`]));
    const items = [
      ...frontShort.map((f) => ({ label: labelF.get(f.id)!, canvas: grabbed.get(f.id)!, yawDeg: f.yawDeg })),
      ...sideShort.map((f) => ({ label: labelS.get(f.id)!, canvas: grabbed.get(f.id)!, yawDeg: f.yawDeg })),
    ];
    const pick = await askGemini(items, signal);
    const frontRanked = pick ? applyPick(frontShort, pick.front, (c) => labelF.get(c.id)!) : frontShort;
    const sideRanked = pick ? applyPick(sideShort, pick.side, (c) => labelS.get(c.id)!) : sideShort;
    if (pick?.issues.length) notes.push(...pick.issues);

    // ── Full analysis (masks, tilt, lighting) for the top few of each ──
    const process = async (f: ScoredFrame, view: 'front' | 'side', n: number, total: number): Promise<Processed | null> => {
      checkAbort(signal);
      report(`Measuring frame ${n}/${total}…`, 70 + (n / total) * 24);
      const canvas = grabbed.get(f.id)!;
      const light = autoLighten(canvas);
      const body = await detectBody(canvas);
      if (body.landmarks.length < 8) return null;
      const fix = rectifyTilt(canvas, body.landmarks, body.silhouette, meta, view);
      return {
        scored: f,
        landmarks: fix.landmarks,
        silhouette: fix.silhouette,
        rectifiedUrl: fix.applied ? fix.canvas.toDataURL('image/jpeg', 0.85) : canvas.toDataURL('image/jpeg', 0.85),
        previewUrl: canvas.toDataURL('image/jpeg', 0.8),
        tiltNote: fix.applied ? `Camera tilt ${fix.tiltDeg.toFixed(1)}° corrected.` : fix.skipped === 'too_tilted' ? `Camera was tilted ${fix.tiltDeg.toFixed(0)}° — too steep to correct.` : undefined,
        lightNote: light.applied ? 'Dark footage was brightened for analysis.' : undefined,
      };
    };

    const TOP = 3;
    const total = Math.min(TOP, frontRanked.length) + Math.min(TOP, sideRanked.length);
    let n = 0;
    const fronts: Processed[] = [];
    const sides: Processed[] = [];
    for (const f of frontRanked.slice(0, TOP)) {
      const p = await process(f, 'front', ++n, total);
      if (p) fronts.push(p);
    }
    for (const f of sideRanked.slice(0, TOP)) {
      const p = await process(f, 'side', ++n, total);
      if (p) sides.push(p);
    }
    if (fronts.length === 0) throw new VideoAnalysisError('We couldn’t read your body clearly in the front-facing frames.', 'no_front');
    if (sides.length === 0) throw new VideoAnalysisError('We couldn’t read your body clearly in the side-on frames.', 'no_side');

    // ── Measure every front/side pairing and take the consensus ──
    report('Cross-checking measurements…', 96);
    const sets: Record<string, number>[] = [];
    for (const f of fronts) {
      for (const s of sides) {
        if (!f.silhouette || !s.silhouette || !checkPosePair(f.landmarks, s.landmarks).ok) continue;
        const g = computeGeometricMeasurements(
          { landmarks: f.landmarks, silhouette: f.silhouette },
          { landmarks: s.landmarks, silhouette: s.silhouette },
          heightCm
        );
        if (g) sets.push(g);
      }
    }
    const consensus = consensusMeasurements(sets);
    const agreement = consensus ? agreementNote(consensus) : null;
    if (!consensus) notes.push('We couldn’t outline your body precisely, so the estimate will lean on the AI check.');

    const tiltNote = fronts[0].tiltNote ?? sides[0].tiltNote;
    if (tiltNote) notes.push(tiltNote);
    if (fronts[0].lightNote ?? sides[0].lightNote) notes.push('Dark footage was brightened for analysis.');

    const shot = (p: Processed, view: 'front' | 'side'): VideoShot => ({
      dataUrl: p.rectifiedUrl,
      previewUrl: p.previewUrl,
      landmarks: p.landmarks,
      hasCriticalIssue: assessCaptureQuality(p.landmarks, view).hasCriticalIssue,
    });

    report('Done', 100);
    return {
      front: shot(fronts[0], 'front'),
      side: shot(sides[0], 'side'),
      geometric: consensus ? consensus.values : null,
      notes: Array.from(new Set(notes)),
      agreement,
      alternatives: { front: fronts.slice(1).map((p) => shot(p, 'front')), side: sides.slice(1).map((p) => shot(p, 'side')) },
      stats: { sampled: scored.length, withBody, pairs: sets.length, usedGemini: !!pick },
    };
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
}
