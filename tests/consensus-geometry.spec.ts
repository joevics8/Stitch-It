import { describe, expect, it } from 'vitest';
import { computeGeometricMeasurements, type BodyView, type Silhouette } from '@/lib/body-geometry';
import { agreementNote, consensusMeasurements } from '@/lib/video-frames';
import type { NamedLandmark } from '@/lib/pose';
import { rng } from './helpers/synthetic';

const W = 400;
const H = 800;
const lmk = (name: string, x: number, y: number): NamedLandmark => ({ name, x: x / W, y: y / H, z: 0, visibility: 0.99 });
const body = (halfWidth: number, jitterPx: number, r: ReturnType<typeof rng>): Silhouette => {
  const data = new Uint8Array(W * H);
  const hw = halfWidth + r.gauss() * jitterPx;
  for (let y = 40; y <= 760; y++)
    for (let x = 0; x < W; x++) {
      const cx = 200;
      const ok = y < 110 ? Math.abs(x - cx) < (y < 80 ? 35 : 15) * (halfWidth / 60) : y < 400 ? Math.abs(x - cx) < hw : Math.abs(x - cx) < hw * 0.9;
      data[y * W + x] = ok ? 1 : 0;
    }
  return { width: W, height: H, data };
};
const landmarks = (sx: number, r: ReturnType<typeof rng>): NamedLandmark[] => {
  const j = () => r.gauss() * 1.5;
  return [
    lmk('nose', 200, 60 + j()), lmk('left_shoulder', 200 - sx, 130 + j()), lmk('right_shoulder', 200 + sx, 130 + j()),
    lmk('left_elbow', 200 - sx - 10, 250), lmk('right_elbow', 200 + sx + 10, 250), lmk('left_wrist', 200 - sx - 15, 370), lmk('right_wrist', 200 + sx + 15, 370),
    lmk('left_hip', 160, 400 + j()), lmk('right_hip', 240, 400 + j()), lmk('left_knee', 190, 580), lmk('right_knee', 210, 580),
    lmk('left_ankle', 190, 730 + j()), lmk('right_ankle', 210, 730 + j()),
  ];
};

function pairGeometry(r: ReturnType<typeof rng>, o: { frontHW?: number; sideHW?: number; jitter?: number } = {}) {
  const jitter = o.jitter ?? 1.5;
  const front: BodyView = { landmarks: landmarks(60, r), silhouette: body(o.frontHW ?? 60, jitter, r) };
  const side: BodyView = { landmarks: landmarks(3, r), silhouette: body(o.sideHW ?? 40, jitter, r) };
  return computeGeometricMeasurements(front, side, 180)!;
}

describe('multi-frame consensus on real geometry code', () => {
  const clean = pairGeometry(rng(1), { jitter: 0 });

  it('nine slightly different frame pairs agree with the clean measurement within 3%', () => {
    const r = rng(2);
    const sets = Array.from({ length: 9 }, () => pairGeometry(r));
    const c = consensusMeasurements(sets)!;
    for (const k of ['chest', 'waist', 'hip', 'neck', 'thigh']) {
      expect(Math.abs(c.values[k] - clean[k]) / clean[k], k).toBeLessThan(0.03);
    }
    expect(agreementNote(c)!.level).not.toBe('low');
  });

  it('a corrupted pair (mask 40% too wide) barely moves the median', () => {
    const r = rng(3);
    const sets = Array.from({ length: 8 }, () => pairGeometry(r));
    sets.push(pairGeometry(r, { frontHW: 84, sideHW: 56 })); // a bad segmentation
    const c = consensusMeasurements(sets)!;
    for (const k of ['chest', 'waist', 'hip']) expect(Math.abs(c.values[k] - clean[k]) / clean[k], k).toBeLessThan(0.04);
  });

  it('flags disagreement when pairs genuinely differ', () => {
    const r = rng(4);
    const sets = [pairGeometry(r, { frontHW: 45 }), pairGeometry(r, { frontHW: 60 }), pairGeometry(r, { frontHW: 78 })];
    expect(agreementNote(consensusMeasurements(sets)!)!.level).toBe('low');
  });

  it('is deterministic for identical input', () => {
    const a = consensusMeasurements([pairGeometry(rng(9)), pairGeometry(rng(9))])!;
    const b = consensusMeasurements([pairGeometry(rng(9)), pairGeometry(rng(9))])!;
    expect(a.values).toEqual(b.values);
  });
});
