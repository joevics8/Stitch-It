import { describe, expect, it } from 'vitest';
import fixture from './fixtures/real-video-frames.json';
import { adaptiveScan, scoreFrames, selectCandidates, type FrameStat } from '@/lib/video-frames';
import type { NamedLandmark } from '@/lib/pose';

/**
 * A real video (ffmpeg: your front photo → cross-fade → your side photo → cross-fade → front),
 * run through the real MediaPipe pose model. The truth label of each frame is NOT given to the algorithm.
 */
type Row = FrameStat & { truth: 'front' | 'side' | 'fade' };
const frames = (fixture as { frames: Row[] }).frames.map((f) => ({ ...f, landmarks: f.landmarks as NamedLandmark[] }));
/**
 * Ground truth from the video's own timeline (front 0–3 s, fade 3–5, side 5–7, fade 7–9, front 9–13):
 * a frame counts as a view when at least 80% of what is on screen is that photo.
 */
function labelAt(t: number): 'front' | 'side' | 'fade' {
  const side = t < 3 ? 0 : t < 5 ? (t - 3) / 2 : t < 7 ? 1 : t < 9 ? 1 - (t - 7) / 2 : 0;
  return side <= 0.2 ? 'front' : side >= 0.8 ? 'side' : 'fade';
}
const truthOf = new Map(frames.map((f) => [f.id, labelAt(f.t)]));

describe('real pose output on a real video', () => {
  const scored = scoreFrames(frames);
  const sel = selectCandidates(scored, { perView: 4 });

  it('finds both views', () => {
    expect(sel.front.length).toBeGreaterThan(0);
    expect(sel.side.length).toBeGreaterThan(0);
  });

  it('the best front candidate really is a front moment, not a cross-fade ghost', () => {
    expect(truthOf.get(sel.front[0].id)).toBe('front');
  });

  it('the best side candidate really is a side moment', () => {
    expect(truthOf.get(sel.side[0].id)).toBe('side');
  });

  it('every shortlisted frame is of the right kind (no mid-fade frames offered)', () => {
    for (const f of sel.front) expect(truthOf.get(f.id), `front candidate at ${f.t}s`).toBe('front');
    for (const f of sel.side) expect(truthOf.get(f.id), `side candidate at ${f.t}s`).toBe('side');
  });

  it('yaw estimates agree with what the video shows', () => {
    const fronts = scored.filter((f) => truthOf.get(f.id) === 'front' && Number.isFinite(f.yawDeg));
    const sides = scored.filter((f) => truthOf.get(f.id) === 'side' && Number.isFinite(f.yawDeg));
    expect(fronts.length).toBeGreaterThan(10);
    expect(sides.length).toBeGreaterThan(3);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(fronts.map((f) => f.yawDeg))).toBeLessThan(15);
    expect(mean(sides.map((f) => f.yawDeg))).toBeGreaterThan(70);
  });

  it('is stable if the same video is re-ordered or has frames removed', () => {
    const shuffled = [...frames].reverse();
    const a = selectCandidates(scoreFrames(shuffled));
    expect(truthOf.get(a.front[0].id)).toBe('front');
    expect(truthOf.get(a.side[0].id)).toBe('side');
    // Drop every third frame (a slower phone sampling less often).
    const thinned = frames.filter((_, i) => i % 3 !== 0);
    const b = selectCandidates(scoreFrames(thinned));
    expect(truthOf.get(b.front[0].id)).toBe('front');
    expect(truthOf.get(b.side[0].id)).toBe('side');
  });

  it('survives losing the person in a random 25% of frames, repeatedly', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let run = 0; run < 100; run++) {
      const damaged = frames.map((f) => (rand() < 0.25 ? { ...f, landmarks: [] as NamedLandmark[] } : f));
      const s = selectCandidates(scoreFrames(damaged));
      if (s.front.length) expect(truthOf.get(s.front[0].id), `run ${run}`).toBe('front');
      if (s.side.length) expect(truthOf.get(s.side[0].id), `run ${run}`).toBe('side');
    }
  });
});

describe('adaptive scan on the real video (real pose output, ~15 frames)', () => {
  // The fixture was measured at 48 times; a sampler returns whichever measured frame is nearest in time.
  const sampler = async (t: number) => {
    const nearest = frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return { landmarks: nearest.landmarks, sharpness: nearest.sharpness, brightness: nearest.brightness };
  };
  it('still finds a true front and a true side while looking at far fewer frames', async () => {
    let looked = 0;
    const counted = async (t: number) => {
      looked++;
      return sampler(t);
    };
    const got = await adaptiveScan((fixture as { duration: number }).duration, counted);
    expect(looked).toBeLessThanOrEqual(15);
    const sel = selectCandidates(scoreFrames(got));
    const nearestLabel = (t: number) => labelAt(frames.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).t);
    expect(sel.front.length).toBeGreaterThan(0);
    expect(sel.side.length).toBeGreaterThan(0);
    expect(nearestLabel(sel.front[0].t)).toBe('front');
    expect(nearestLabel(sel.side[0].t)).toBe('side');
  });
});
