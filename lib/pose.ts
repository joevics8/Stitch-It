'use client';

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { autoLighten, type LightingResult } from '@/lib/lighting';

type Variant = 'gpu-mask' | 'cpu-mask' | 'cpu-plain' | 'gpu-plain';
const landmarkers: Partial<Record<Variant, Promise<PoseLandmarker>>> = {};

async function createLandmarker(delegate: 'GPU' | 'CPU', masks: boolean): Promise<PoseLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm'
  );
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
      delegate,
    },
    runningMode: 'IMAGE',
    numPoses: 1,
    // Defaults are 0.5. A person standing 2–3m away is small in frame and scores lower;
    // a looser threshold finds them, and the framing checks then give specific feedback.
    minPoseDetectionConfidence: 0.3,
    minPosePresenceConfidence: 0.3,
    outputSegmentationMasks: masks,
  });
}

/**
 * Variants, most capable first. The GPU delegate and segmentation masks both
 * misbehave on some phones, so detection falls back through CPU and then to
 * landmarks only (geometry then falls back to the AI estimate).
 */
function getLandmarker(variant: Variant = 'gpu-mask'): Promise<PoseLandmarker> {
  let p = landmarkers[variant];
  if (!p) {
    const make =
      variant === 'gpu-mask'
        ? createLandmarker('GPU', true).catch(() => createLandmarker('CPU', true))
        : variant === 'cpu-mask'
        ? createLandmarker('CPU', true)
        : variant === 'gpu-plain'
        ? createLandmarker('GPU', false).catch(() => createLandmarker('CPU', false))
        : createLandmarker('CPU', false);
    p = make.catch((err) => {
      delete landmarkers[variant]; // so a retry really retries
      throw err;
    });
    landmarkers[variant] = p;
  }
  return p;
}

/** Start downloading the model early (e.g. on the height step) so analysis is fast. */
export function preloadPoseModel(): void {
  getLandmarker().catch(() => {});
}

export interface NamedLandmark {
  name: string;
  x: number;
  y: number;
  z: number;
  /** 0-1 likelihood this point was actually visible (not occluded/guessed). */
  visibility: number;
}

// Subset of MediaPipe's 33 pose landmarks that actually matter for tailor
// measurements — index positions per the official pose landmark map.
const RELEVANT_LANDMARKS: Record<number, string> = {
  0: 'nose',
  11: 'left_shoulder',
  12: 'right_shoulder',
  13: 'left_elbow',
  14: 'right_elbow',
  15: 'left_wrist',
  16: 'right_wrist',
  23: 'left_hip',
  24: 'right_hip',
  25: 'left_knee',
  26: 'right_knee',
  27: 'left_ankle',
  28: 'right_ankle',
};

// Key points that most affect measurement accuracy if occluded or guessed.
const CRITICAL_LANDMARKS = new Set([
  'left_shoulder', 'right_shoulder', 'left_hip', 'right_hip', 'left_wrist', 'right_wrist',
]);

const LOW_VISIBILITY_THRESHOLD = 0.5;

export interface CaptureQuality {
  lowConfidencePoints: string[];
  hasCriticalIssue: boolean;
}

/** Flags landmarks MediaPipe wasn't confident about, so the UI can warn early. */
export function assessCaptureQuality(landmarks: NamedLandmark[], view: 'front' | 'side' = 'front'): CaptureQuality {
  const lowConfidencePoints = landmarks
    .filter((l) => l.visibility < LOW_VISIBILITY_THRESHOLD)
    .map((l) => l.name);
  if (view === 'side') {
    // Turned sideways, the far shoulder, hip and wrist are hidden by the near ones — that's
    // normal. It's only a problem if BOTH of a pair are unclear.
    const low = new Set(lowConfidencePoints);
    const bothLow = ['shoulder', 'hip', 'wrist'].some((p) => low.has(`left_${p}`) && low.has(`right_${p}`));
    return { lowConfidencePoints, hasCriticalIssue: bothLow };
  }
  const hasCriticalIssue = lowConfidencePoints.some((name) => CRITICAL_LANDMARKS.has(name));
  return { lowConfidencePoints, hasCriticalIssue };
}

export interface BodyDetection {
  landmarks: NamedLandmark[];
  /** Binary person mask at the analysed image's resolution, or null if unavailable. */
  silhouette: { width: number; height: number; data: Uint8Array } | null;
}

/**
 * Runs pose detection on a prepared canvas and returns the named landmarks
 * (with MediaPipe's visibility score) plus the person's segmentation mask.
 */
export async function detectBody(source: HTMLImageElement | HTMLCanvasElement): Promise<BodyDetection> {
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  // Lazily built: the detector struggles when the body touches the image edge,
  // so the second pass adds grey padding around the photo.
  const pad = Math.round(0.25 * Math.max(w, h));
  let padded: HTMLCanvasElement | null = null;
  const getPadded = () => {
    if (padded) return padded;
    padded = document.createElement('canvas');
    padded.width = w + 2 * pad;
    padded.height = h + 2 * pad;
    const ctx = padded.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, padded.width, padded.height);
      ctx.drawImage(source, pad, pad, w, h);
    }
    return padded;
  };

  const variants: Variant[] = ['gpu-mask', 'cpu-mask', 'cpu-plain'];
  for (const variant of variants) {
    try {
      const first = await detectOnce(source, variant);
      if (first.landmarks.length > 0) return first;

      const pc = getPadded();
      const second = await detectOnce(pc, variant);
      if (second.landmarks.length === 0) continue;

      // Map everything back into the original image's coordinates.
      const landmarks = second.landmarks.map((l) => ({
        ...l,
        x: (l.x * pc.width - pad) / w,
        y: (l.y * pc.height - pad) / h,
      }));
      let silhouette: BodyDetection['silhouette'] = null;
      const m = second.silhouette;
      if (m) {
        const data = new Uint8Array(w * h);
        const sx = m.width / pc.width;
        const sy = m.height / pc.height;
        for (let y = 0; y < h; y++) {
          const my = Math.min(m.height - 1, Math.floor((y + pad) * sy));
          for (let x = 0; x < w; x++) {
            data[y * w + x] = m.data[my * m.width + Math.min(m.width - 1, Math.floor((x + pad) * sx))];
          }
        }
        silhouette = { width: w, height: h, data };
      }
      return { landmarks, silhouette };
    } catch (err) {
      console.warn(`Pose detection failed on variant ${variant}`, err);
    }
  }
  return { landmarks: [], silhouette: null };
}

async function detectOnce(source: HTMLImageElement | HTMLCanvasElement, variant: Variant): Promise<BodyDetection> {
  const landmarker = await getLandmarker(variant);
  const result = landmarker.detect(source);
  const pose = result.landmarks?.[0];
  if (!pose) {
    result.segmentationMasks?.forEach((m) => m.close());
    return { landmarks: [], silhouette: null };
  }

  const landmarks = Object.entries(RELEVANT_LANDMARKS).map(([indexStr, name]) => {
    const point = pose[Number(indexStr)];
    return { name, x: point.x, y: point.y, z: point.z, visibility: point.visibility };
  });

  let silhouette: BodyDetection['silhouette'] = null;
  const mask = result.segmentationMasks?.[0];
  if (mask) {
    try {
      const f = mask.getAsFloat32Array();
      const data = new Uint8Array(f.length);
      for (let i = 0; i < f.length; i++) data[i] = f[i] > 0.5 ? 1 : 0;
      silhouette = { width: mask.width, height: mask.height, data };
    } catch {
      silhouette = null;
    }
  }
  result.segmentationMasks?.forEach((m) => m.close());
  return { landmarks, silhouette };
}

export async function detectPoseLandmarks(
  source: HTMLImageElement | HTMLCanvasElement
): Promise<NamedLandmark[]> {
  return (await detectBody(source)).landmarks;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

const MAX_DIMENSION = 1280;

export interface PreparedImage {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  /** Set when the photo was dark/hazy and got brightened for analysis. */
  lighting?: LightingResult;
}

/**
 * Loads an image and draws it to a canvas, downscaled to a sane max
 * dimension. Drawing through <img> -> canvas forces the browser to decode
 * using its orientation-corrected bitmap, which sidesteps EXIF rotation
 * bugs that can otherwise scramble which point is "shoulder" vs "hip" —
 * on top of cutting payload size for both on-device detection and the
 * upload to Gemini.
 */
export async function prepareImage(src: string): Promise<PreparedImage> {
  const img = await loadImage(src);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.round(img.naturalWidth * scale);
  const height = Math.round(img.naturalHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare image for analysis.');
  ctx.drawImage(img, 0, 0, width, height);

  // Indoor photos are often dim or backlit; lift them before detection and measurement.
  const lighting = autoLighten(canvas);

  return { canvas, dataUrl: canvas.toDataURL('image/jpeg', 0.85), lighting };
}

export interface FramingCheck {
  ok: boolean;
  problem: string | null;
}

const byName = (landmarks: NamedLandmark[], name: string) => landmarks.find((l) => l.name === name);

/**
 * Scale accuracy depends on the whole body being in frame. Flags photos where
 * the head or feet are cut off, or the person is too small in the frame.
 */
export function checkFullBodyFraming(landmarks: NamedLandmark[]): FramingCheck {
  const nose = byName(landmarks, 'nose');
  const ankles = ['left_ankle', 'right_ankle'].map((n) => byName(landmarks, n)).filter(Boolean) as NamedLandmark[];
  if (!nose || ankles.length === 0) return { ok: false, problem: 'We could not see your whole body.' };

  const lowestAnkle = Math.max(...ankles.map((a) => a.y));
  if (nose.y < 0.02) return { ok: false, problem: 'Your head is cut off at the top of the photo.' };
  // In a side profile one ankle is hidden behind the other, so only require that at least one is seen.
  if (lowestAnkle > 0.98 || ankles.every((a) => a.visibility < 0.4)) {
    return { ok: false, problem: 'Your feet are cut off or hidden. Step back so your whole body fits.' };
  }
  // nose→ankle is ~75% of full height, so 0.4 means the person fills over half the frame.
  if (lowestAnkle - nose.y < 0.4) {
    return { ok: false, problem: 'You look too small in the frame. Move a little closer.' };
  }
  return { ok: true, problem: null };
}

/** Horizontal distance between the shoulders, normalised 0-1. */
export function shoulderSpan(landmarks: NamedLandmark[]): number {
  const l = byName(landmarks, 'left_shoulder');
  const r = byName(landmarks, 'right_shoulder');
  if (!l || !r) return 0;
  return Math.abs(l.x - r.x);
}

/**
 * Checks the pair is really one front-on and one side-on shot. A person
 * facing the camera has a wide shoulder span; side-on it collapses.
 */
export function checkPosePair(front: NamedLandmark[], side: NamedLandmark[]): FramingCheck {
  const f = shoulderSpan(front);
  const s = shoulderSpan(side);
  if (f < 0.1) return { ok: false, problem: 'The front photo does not look front-facing. Face the camera directly.' };
  if (s > f * 0.7) return { ok: false, problem: 'The side photo does not look side-on. Turn a full 90°.' };
  return { ok: true, problem: null };
}

/**
 * Landmarks only (no segmentation mask, no retries): about 3× faster than detectBody, used to
 * scan dozens of video frames. Returns [] if nobody is found.
 */
export async function detectLandmarksFast(source: HTMLImageElement | HTMLCanvasElement): Promise<NamedLandmark[]> {
  for (const variant of ['gpu-plain', 'cpu-plain'] as Variant[]) {
    try {
      return (await detectOnce(source, variant)).landmarks;
    } catch (err) {
      console.warn(`Fast pose detection failed on ${variant}`, err);
    }
  }
  return [];
}
