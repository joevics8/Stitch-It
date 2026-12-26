import type { NamedLandmark } from '@/lib/pose';
import type { FrameStat } from '@/lib/video-frames';
import { planSampleTimes } from '@/lib/video-frames';

/** Small seeded RNG so failures are reproducible. */
export function rng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => {
    const u = Math.max(next(), 1e-9);
    const v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return { next, gauss };
}

// A person in local coordinates: x = person's left (+), y = down, zf = forward (towards where they face).
const SKELETON: Record<string, [number, number, number]> = {
  nose: [0, -0.32, 0.09],
  left_shoulder: [0.19, -0.2, 0],
  right_shoulder: [-0.19, -0.2, 0],
  left_elbow: [0.27, 0.05, 0],
  right_elbow: [-0.27, 0.05, 0],
  left_wrist: [0.3, 0.28, 0],
  right_wrist: [-0.3, 0.28, 0],
  left_hip: [0.12, 0.22, 0],
  right_hip: [-0.12, 0.22, 0],
  left_knee: [0.11, 0.62, 0],
  right_knee: [-0.11, 0.62, 0],
  left_ankle: [0.1, 1.0, 0],
  right_ankle: [-0.1, 1.0, 0],
};

export interface PoseOptions {
  noise?: number;
  zNoise?: number;
  /** Simulate the pose model swapping left/right when the back is to the camera. */
  swapOnBack?: boolean;
  scale?: number;
  /** Person's centre in the frame (0–1). */
  cx?: number;
}

/**
 * Landmarks as the pose model would report them for a person turned `yawDeg` away from the camera.
 * Camera convention: x right, y down, MediaPipe z is smaller when nearer the camera.
 */
export function poseAtYaw(yawDeg: number, r: ReturnType<typeof rng>, o: PoseOptions = {}): NamedLandmark[] {
  const { noise = 0.004, zNoise = 0.03, swapOnBack = false, scale = 0.6, cx = 0.5 } = o;
  const th = (yawDeg * Math.PI) / 180;
  const back = Math.cos(th) < -0.25;
  const out: NamedLandmark[] = [];
  for (const [name, [xl, y, zf]] of Object.entries(SKELETON)) {
    const x = xl * Math.cos(th) + zf * Math.sin(th);
    const zCam = -xl * Math.sin(th) + zf * Math.cos(th); // + = towards camera
    const px = cx + x * scale;
    // Vertically centred, so a bigger `scale` means a bigger person but still fully in frame (up to ~0.7).
    const py = (1 - 1.32 * scale) / 2 + (y + 0.32) * scale;
    let vis = 0.98;
    if (name === 'nose') vis = back ? 0.08 : Math.abs(Math.sin(th)) > 0.97 ? 0.7 : 0.97;
    // The far shoulder/hip are hidden by the near one in a side view.
    if (/left_(shoulder|hip|elbow|wrist)/.test(name)) vis = Math.min(vis, 0.98 - 0.45 * Math.max(0, Math.sin(th)));
    if (/right_(shoulder|hip|elbow|wrist)/.test(name)) vis = Math.min(vis, 0.98 - 0.45 * Math.max(0, -Math.sin(th)));
    out.push({
      name,
      x: px + r.gauss() * noise,
      y: py + r.gauss() * noise,
      // Real pose-model depth is exaggerated (~3× the image-plane scale) — see tests/fixtures/real-landmarks.json.
      z: -zCam * scale * 3 + r.gauss() * zNoise,
      visibility: Math.max(0, Math.min(1, vis + r.gauss() * 0.02)),
    });
  }
  if (swapOnBack && back) {
    // Mislabel left/right, as pose models sometimes do when you face away.
    const swap = (a: string, b: string) => {
      const A = out.find((l) => l.name === a)!;
      const B = out.find((l) => l.name === b)!;
      const n = A.name;
      A.name = B.name;
      B.name = n;
    };
    for (const part of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle']) swap(`left_${part}`, `right_${part}`);
  }
  return out;
}

export type YawFn = (t: number, duration: number) => number;

/** Hold facing the camera for 2 s, turn steadily, return to the front and hold for the last 2 s. */
export const uniformTurn: YawFn = (t, d) => (t <= 2 ? 0 : t >= d - 2 ? 360 : (360 * (t - 2)) / (d - 4));
/** Starts turning immediately — the case the recording instructions are meant to prevent. */
export const immediateTurn: YawFn = (t, d) => (360 * t) / d;
/** Front → side → back → side → front, with pauses at the cardinal poses. */
export const pausingTurn: YawFn = (t, d) => {
  const u = t / d;
  const stops = [0, 90, 180, 270, 360];
  const seg = Math.min(3, Math.floor(u * 4));
  const local = u * 4 - seg;
  const eased = local < 0.25 ? 0 : local > 0.75 ? 1 : (local - 0.25) / 0.5;
  return stops[seg] + (stops[seg + 1] - stops[seg]) * eased;
};
export const quarterTurnOnly: YawFn = (t, d) => 90 * Math.min(1, t / (d * 0.6));

export interface SimOptions extends PoseOptions {
  duration?: number;
  yaw?: YawFn;
  /** Fraction of frames where nobody is detected. */
  dropout?: number;
  /** Peak turning speed (deg/s) above which frames get motion blur. */
  blurAbove?: number;
  maxFrames?: number;
}

/** A whole simulated video as the browser pass would measure it. */
export function simulateVideo(seed: number, o: SimOptions = {}): { frames: FrameStat[]; yawOf: (id: number) => number } {
  const r = rng(seed);
  const duration = o.duration ?? 12 + r.next() * 8;
  const yawFn = o.yaw ?? uniformTurn;
  const times = planSampleTimes(duration, { maxFrames: o.maxFrames ?? 48 });
  const yaws = new Map<number, number>();
  const frames: FrameStat[] = times.map((t, id) => {
    const yaw = yawFn(t, duration);
    yaws.set(id, yaw);
    const dt = 0.1;
    const speed = Math.abs(yawFn(Math.min(duration, t + dt), duration) - yawFn(Math.max(0, t - dt), duration)) / (2 * dt);
    const blurry = speed > (o.blurAbove ?? 70);
    const dropped = r.next() < (o.dropout ?? 0);
    return {
      id,
      t,
      landmarks: dropped ? [] : poseAtYaw(yaw + (r.next() - 0.5) * 2, r, o),
      sharpness: (blurry ? 20 : 120) * (0.85 + r.next() * 0.3),
      brightness: 0.45 + r.gauss() * 0.04,
    };
  });
  return { frames, yawOf: (id) => yaws.get(id) ?? NaN };
}

/** Distance between two angles on a circle (degrees). */
export const angDiff = (a: number, b: number) => {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
};

/** A video you can query at any time — counts how many frames get looked at. */
export function makeSampler(seed: number, o: SimOptions = {}) {
  const r = rng(seed);
  const duration = o.duration ?? 12 + r.next() * 8;
  const yawFn = o.yaw ?? uniformTurn;
  const state = { calls: 0 };
  const sampler = async (t: number) => {
    state.calls++;
    const yaw = yawFn(t, duration);
    const dt = 0.1;
    const speed = Math.abs(yawFn(Math.min(duration, t + dt), duration) - yawFn(Math.max(0, t - dt), duration)) / (2 * dt);
    const blurry = speed > (o.blurAbove ?? 70);
    const dropped = r.next() < (o.dropout ?? 0);
    return {
      landmarks: dropped ? [] : poseAtYaw(yaw + (r.next() - 0.5) * 2, r, o),
      sharpness: (blurry ? 20 : 120) * (0.85 + r.next() * 0.3),
      brightness: 0.45 + r.gauss() * 0.04,
    };
  };
  return { duration, sampler, state, yawAt: (t: number) => yawFn(t, duration) };
}
