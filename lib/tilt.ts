import type { NamedLandmark } from '@/lib/pose';

/**
 * Camera-tilt handling. The phone's accelerometer gives the direction of
 * gravity in the device frame. From that we know exactly how far the camera
 * was pitched and rolled when the photo was taken, and can re-project the
 * photo (and its landmarks and silhouette) as if the camera had been level.
 * A pure camera rotation is a homography, so the correction is exact apart
 * from the focal-length estimate.
 */

export interface TiltMeta {
  /** Unit "up" vector in the device frame (x right, y top edge, z out of screen). */
  gravity: [number, number, number];
  facing: 'user' | 'environment';
}

/** Below this the photo is left untouched — resampling would cost more than it fixes. */
export const NEGLIGIBLE_TILT_DEG = 1.5;
/** Beyond this the focal-length guess dominates the error, so we don't attempt a fix. */
export const MAX_CORRECTABLE_TILT_DEG = 25;
/** Focal length as a fraction of the image's long side (typical phone main/selfie camera). */
const FOCAL_RATIO = 0.7;

type V3 = [number, number, number];
type M3 = [number, number, number, number, number, number, number, number, number]; // row-major

const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * Turns a raw accelerometer reading into a unit "up" vector.
 * Browsers disagree on the sign of accelerationIncludingGravity (Android
 * reports +g upward, iOS the opposite). The camera UI is portrait with the
 * top edge up, so we force the y component positive. Returns null in landscape
 * or free fall, where we can't trust it.
 */
export function normalizeGravity(raw: { x: number | null; y: number | null; z: number | null }): V3 | null {
  if (raw.x == null || raw.y == null || raw.z == null) return null;
  const n = Math.hypot(raw.x, raw.y, raw.z);
  if (n < 1) return null;
  let u: V3 = [raw.x / n, raw.y / n, raw.z / n];
  if (Math.abs(u[1]) < 0.5) return null;
  if (u[1] < 0) u = [-u[0], -u[1], -u[2]];
  return u;
}

/** Human-readable tilt of the camera away from level. */
export function tiltDegrees(gravity: V3): { total: number; roll: number; pitch: number } {
  const [x, y, z] = gravity;
  return {
    total: deg(Math.acos(clamp(y, -1, 1))),
    roll: deg(Math.atan2(x, y)),
    pitch: deg(Math.atan2(z, Math.hypot(x, y))),
  };
}

/** World "up" expressed in the camera frame (x right, y down, z forward). */
function upInCamera(meta: TiltMeta): V3 {
  const [x, y, z] = meta.gravity;
  // Back camera: image-right = device x, image-down = -y, forward = -z.
  // Front camera (unmirrored frame): image-right = -x, image-down = -y, forward = +z.
  return meta.facing === 'environment' ? [x, -y, -z] : [-x, -y, z];
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function mul(a: M3, b: M3): M3 {
  const o = new Array(9).fill(0) as M3;
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c];
  return o;
}
const transpose = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/** Smallest rotation taking vector a onto b (Rodrigues). */
function alignRotation(a: V3, b: V3): M3 | null {
  const c = dot(a, b);
  if (c < -0.999) return null;
  const [vx, vy, vz] = cross(a, b);
  const vm: M3 = [0, -vz, vy, vz, 0, -vx, -vy, vx, 0];
  const vv = mul(vm, vm);
  const k = 1 / (1 + c);
  return [
    1 + vm[0] + vv[0] * k, vm[1] + vv[1] * k, vm[2] + vv[2] * k,
    vm[3] + vv[3] * k, 1 + vm[4] + vv[4] * k, vm[5] + vv[5] * k,
    vm[6] + vv[6] * k, vm[7] + vv[7] * k, 1 + vm[8] + vv[8] * k,
  ];
}

export interface Rectifier {
  /** Tilted photo → level photo. */
  forward: M3;
  /** Level photo → tilted photo (used to sample source pixels). */
  inverse: M3;
}

/** Homography that re-renders a photo as if taken with a level camera. */
export function buildRectifier(
  meta: TiltMeta,
  width: number,
  height: number,
  /** Pixel the output should keep in place (e.g. the body centre), so the person stays in frame. */
  anchor?: [number, number]
): Rectifier | null {
  const Q = alignRotation(upInCamera(meta), [0, -1, 0]);
  if (!Q) return null;
  const f = FOCAL_RATIO * Math.max(width, height);
  const cx = width / 2;
  const cy = height / 2;
  const K: M3 = [f, 0, cx, 0, f, cy, 0, 0, 1];
  const Ki: M3 = [1 / f, 0, -cx / f, 0, 1 / f, -cy / f, 0, 0, 1];
  const H0 = mul(mul(K, Q), Ki);
  const H0i = mul(mul(K, transpose(Q)), Ki);
  if (!anchor) return { forward: H0, inverse: H0i };

  // Levelling a pitched camera slides the scene up or down the frame. A pure
  // shift doesn't change any proportion, so re-centre on the anchor to keep
  // the head and feet inside the image.
  const [mx, my] = mapPoint(H0, anchor[0], anchor[1]);
  const tx = anchor[0] - mx;
  const ty = anchor[1] - my;
  const T: M3 = [1, 0, tx, 0, 1, ty, 0, 0, 1];
  const Ti: M3 = [1, 0, -tx, 0, 1, -ty, 0, 0, 1];
  return { forward: mul(T, H0), inverse: mul(H0i, Ti) };
}

export function mapPoint(m: M3, x: number, y: number): [number, number] {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

/**
 * How far from "level" the body's own geometry looks, in degrees. Front view:
 * shoulder and hip lines should be horizontal. Side view: the hip→shoulder
 * axis should be vertical. Used to confirm a sensor-based correction really
 * helps before applying it.
 */
function levelResidualDeg(ls: NamedLandmark[], w: number, h: number, view: 'front' | 'side', m?: M3): number {
  const get = (n: string) => {
    const l = ls.find((p) => p.name === n);
    if (!l) return null;
    return m ? mapPoint(m, l.x * w, l.y * h) : ([l.x * w, l.y * h] as [number, number]);
  };
  const lineAngle = (a: [number, number], b: [number, number]) => {
    let t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (t > Math.PI / 2) t -= Math.PI;
    if (t < -Math.PI / 2) t += Math.PI;
    return Math.abs(deg(t));
  };
  const ls_ = get('left_shoulder'), rs = get('right_shoulder'), lh = get('left_hip'), rh = get('right_hip');
  if (!ls_ || !rs || !lh || !rh) return 0;
  if (view === 'front') return (lineAngle(ls_, rs) + lineAngle(lh, rh)) / 2;
  const sm: [number, number] = [(ls_[0] + rs[0]) / 2, (ls_[1] + rs[1]) / 2];
  const hm: [number, number] = [(lh[0] + rh[0]) / 2, (lh[1] + rh[1]) / 2];
  return Math.abs(deg(Math.atan2(sm[0] - hm[0], hm[1] - sm[1])));
}

export interface Silhouette {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface RectifyResult {
  canvas: HTMLCanvasElement;
  landmarks: NamedLandmark[];
  silhouette: Silhouette | null;
  /** Total camera tilt in degrees (0 when unknown). */
  tiltDeg: number;
  applied: boolean;
  /** Why no correction was applied, when applied is false and tilt was known. */
  skipped?: 'negligible' | 'too_tilted' | 'sensor_mismatch';
}

/** Re-projects a captured photo, its landmarks and its mask to a level camera. */
export function rectifyTilt(
  canvas: HTMLCanvasElement,
  landmarks: NamedLandmark[],
  silhouette: Silhouette | null,
  meta: TiltMeta | undefined,
  view: 'front' | 'side'
): RectifyResult {
  const unchanged = (tiltDeg: number, skipped?: RectifyResult['skipped']): RectifyResult => ({
    canvas, landmarks, silhouette, tiltDeg, applied: false, skipped,
  });
  if (!meta) return unchanged(0);

  const tiltDeg = tiltDegrees(meta.gravity).total;
  if (tiltDeg < NEGLIGIBLE_TILT_DEG) return unchanged(tiltDeg, 'negligible');
  if (tiltDeg > MAX_CORRECTABLE_TILT_DEG) return unchanged(tiltDeg, 'too_tilted');

  const w = canvas.width;
  const h = canvas.height;
  const pts = landmarks.map((l) => [l.x * w, l.y * h] as [number, number]);
  const anchor: [number, number] | undefined = pts.length
    ? [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length]
    : undefined;
  const rect = buildRectifier(meta, w, h, anchor);
  if (!rect) return unchanged(tiltDeg);

  // Safety net for sensor/axis conventions we can't test on every device:
  // if the correction makes the body look *less* level, don't apply it.
  const before = levelResidualDeg(landmarks, w, h, view);
  const after = levelResidualDeg(landmarks, w, h, view, rect.forward);
  if (after > before + 0.3) return unchanged(tiltDeg, 'sensor_mismatch');

  const ctx = canvas.getContext('2d');
  if (!ctx) return unchanged(tiltDeg);
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new ImageData(w, h);
  const inv = rect.inverse;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [sx, sy] = mapPoint(inv, x + 0.5, y + 0.5);
      const o = (y * w + x) * 4;
      out.data[o + 3] = 255;
      const fx = sx - 0.5, fy = sy - 0.5;
      if (fx < 0 || fy < 0 || fx > w - 1 || fy > h - 1) continue; // outside the source: black
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
      const ax = fx - x0, ay = fy - y0;
      for (let c = 0; c < 3; c++) {
        const p00 = src[(y0 * w + x0) * 4 + c], p10 = src[(y0 * w + x1) * 4 + c];
        const p01 = src[(y1 * w + x0) * 4 + c], p11 = src[(y1 * w + x1) * 4 + c];
        out.data[o + c] = (p00 * (1 - ax) + p10 * ax) * (1 - ay) + (p01 * (1 - ax) + p11 * ax) * ay;
      }
    }
  }
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  outCanvas.getContext('2d')!.putImageData(out, 0, 0);

  const mappedLandmarks = landmarks.map((l) => {
    const [px, py] = mapPoint(rect.forward, l.x * w, l.y * h);
    return { ...l, x: px / w, y: py / h };
  });

  let mappedMask: Silhouette | null = null;
  if (silhouette) {
    const { width: mw, height: mh } = silhouette;
    const data = new Uint8Array(mw * mh);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const [sx, sy] = mapPoint(inv, ((x + 0.5) * w) / mw, ((y + 0.5) * h) / mh);
        const mx = Math.floor((sx * mw) / w), my = Math.floor((sy * mh) / h);
        if (mx >= 0 && my >= 0 && mx < mw && my < mh) data[y * mw + x] = silhouette.data[my * mw + mx];
      }
    }
    mappedMask = { width: mw, height: mh, data };
  }

  return { canvas: outCanvas, landmarks: mappedLandmarks, silhouette: mappedMask, tiltDeg, applied: true };
}
