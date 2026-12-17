'use client';

import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

let landmarkerPromise: Promise<PoseLandmarker> | null = null;

async function createLandmarker(delegate: 'GPU' | 'CPU'): Promise<PoseLandmarker> {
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
    outputSegmentationMasks: true,
  });
}

function getLandmarker(): Promise<PoseLandmarker> {
  if (!landmarkerPromise) {
    // Some phones lack a usable WebGL/GPU delegate — fall back to CPU
    // instead of failing the whole flow. Clear the cache on total failure
    // so a retry actually retries.
    landmarkerPromise = createLandmarker('GPU')
      .catch(() => createLandmarker('CPU'))
      .catch((err) => {
        landmarkerPromise = null;
        throw err;
      });
  }
  return landmarkerPromise;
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
export function assessCaptureQuality(landmarks: NamedLandmark[]): CaptureQuality {
  const lowConfidencePoints = landmarks
    .filter((l) => l.visibility < LOW_VISIBILITY_THRESHOLD)
    .map((l) => l.name);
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
  const landmarker = await getLandmarker();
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

  return { canvas, dataUrl: canvas.toDataURL('image/jpeg', 0.85) };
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
  if (lowestAnkle > 0.98 || ankles.some((a) => a.visibility < 0.4)) {
    return { ok: false, problem: 'Your feet are cut off or hidden. Step back so your whole body fits.' };
  }
  if (lowestAnkle - nose.y < 0.55) {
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
