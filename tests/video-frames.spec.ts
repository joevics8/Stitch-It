import { describe, expect, it } from 'vitest';
import real from './fixtures/real-landmarks.json';
import {
  applyPick,
  agreementNote,
  bodyBox,
  classifyView,
  consensusMeasurements,
  estimateYaw,
  framingOk,
  grayFromRGBA,
  keyVisibility,
  laplacianVariance,
  median,
  normalizedSpan,
  parseFramePick,
  percentile,
  planSampleTimes,
  scoreFrames,
  selectCandidates,
} from '@/lib/video-frames';
import type { NamedLandmark } from '@/lib/pose';
import { angDiff, immediateTurn, pausingTurn, poseAtYaw, quarterTurnOnly, rng, simulateVideo, uniformTurn } from './helpers/synthetic';

// ───────────────────────── real photos (ground truth) ─────────────────────────
describe('real data: your own photos', () => {
  const L = real as Record<string, NamedLandmark[]>;
  it('front photo → yaw near 0° and classified front', () => {
    const yaw = estimateYaw(L.real_front_crop, normalizedSpan(L.real_front_crop));
    expect(yaw).not.toBeNull();
    expect(yaw!).toBeLessThan(15);
    expect(classifyView(yaw, L.real_front_crop.find((l) => l.name === 'nose')!.visibility)).toBe('front');
  });
  it.each(['real_side_full', 'real_side_crop'])('%s → yaw near 90° and classified side', (key) => {
    // A video has frontal frames that set the reference span; use the real front's span for the side shots.
    const ref = normalizedSpan(L.real_front_crop);
    const yaw = estimateYaw(L[key], ref);
    expect(yaw!).toBeGreaterThan(70);
    expect(yaw!).toBeLessThan(110);
    expect(classifyView(yaw, 1)).toBe('side');
  });
});

// ───────────────────────── yaw estimator ─────────────────────────
describe('estimateYaw on a synthetic body', () => {
  const r = rng(1);
  const frontSpan = normalizedSpan(poseAtYaw(0, r, { noise: 0 }))!;

  it('recovers the angle across the full circle (noise-free)', () => {
    for (let yaw = 0; yaw <= 180; yaw += 5) {
      const est = estimateYaw(poseAtYaw(yaw, r, { noise: 0, zNoise: 0 }), frontSpan)!;
      expect(angDiff(est, yaw), `yaw ${yaw}`).toBeLessThan(12);
    }
  });
  it('is symmetric for left/right turns (|yaw| the same)', () => {
    for (const yaw of [20, 45, 70, 90, 120, 160]) {
      const a = estimateYaw(poseAtYaw(yaw, r, { noise: 0, zNoise: 0 }), frontSpan)!;
      const b = estimateYaw(poseAtYaw(360 - yaw, r, { noise: 0, zNoise: 0 }), frontSpan)!;
      expect(angDiff(a, b)).toBeLessThan(6);
    }
  });
  it('tells front from back', () => {
    expect(estimateYaw(poseAtYaw(0, r), frontSpan)!).toBeLessThan(25);
    expect(estimateYaw(poseAtYaw(180, r), frontSpan)!).toBeGreaterThan(155);
  });
  it('returns null (never throws) for unusable landmark sets', () => {
    expect(estimateYaw([], 0.5)).toBeNull();
    expect(estimateYaw([{ name: 'nose', x: 0.5, y: 0.2, z: 0, visibility: 1 }], 0.5)).toBeNull();
  });
  it('survives NaN / Infinity / missing z', () => {
    const base = poseAtYaw(0, r);
    const nan = base.map((l) => ({ ...l, x: NaN, y: Infinity }));
    expect(() => estimateYaw(nan, frontSpan)).not.toThrow();
    const noZ = base.map((l) => ({ ...l, z: undefined as unknown as number }));
    const y = estimateYaw(noZ, frontSpan);
    expect(y === null || Number.isFinite(y)).toBe(true);
  });
});

// ───────────────────────── sampling plan ─────────────────────────
describe('planSampleTimes', () => {
  it.each([0, -3, NaN, Infinity, undefined as unknown as number])('returns [] for duration %s', (d) => {
    expect(planSampleTimes(d)).toEqual([]);
  });
  it('is sorted, in range, and capped', () => {
    for (const d of [0.5, 1, 3, 10, 20, 120]) {
      const t = planSampleTimes(d);
      expect(t.length).toBeLessThanOrEqual(48);
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
      for (const x of t) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(d);
      }
    }
  });
  it('gets a sensible number of frames for a 15 s video', () => {
    expect(planSampleTimes(15).length).toBeGreaterThanOrEqual(40);
  });
  it('handles very short clips with a single mid frame', () => {
    expect(planSampleTimes(0.2)).toHaveLength(1);
  });
});

// ───────────────────────── image-quality primitives ─────────────────────────
describe('laplacianVariance', () => {
  const W = 64;
  const H = 64;
  const checker = (blurPasses: number) => {
    let g = Float32Array.from({ length: W * H }, (_, i) => ((Math.floor((i % W) / 4) + Math.floor(i / W / 4)) % 2 ? 230 : 25));
    for (let p = 0; p < blurPasses; p++) {
      const o = new Float32Array(g);
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          o[i] = (g[i] * 4 + g[i - 1] + g[i + 1] + g[i - W] + g[i + W]) / 8;
        }
      g = o;
    }
    return g;
  };
  it('ranks sharp > mildly blurred > heavily blurred', () => {
    const s0 = laplacianVariance(checker(0), W, H);
    const s2 = laplacianVariance(checker(2), W, H);
    const s8 = laplacianVariance(checker(8), W, H);
    expect(s0).toBeGreaterThan(s2);
    expect(s2).toBeGreaterThan(s8);
  });
  it('is 0 for flat images and tiny / invalid input', () => {
    expect(laplacianVariance(new Float32Array(W * H).fill(120), W, H)).toBe(0);
    expect(laplacianVariance([], 0, 0)).toBe(0);
    expect(laplacianVariance(new Float32Array(4), 2, 2)).toBe(0);
    expect(laplacianVariance(new Float32Array(10), 64, 64)).toBe(0);
  });
  it('grayFromRGBA gives correct luminance and mean', () => {
    const white = new Uint8ClampedArray(4 * 4).fill(255);
    expect(grayFromRGBA(white, 2, 2).mean).toBeCloseTo(1, 3);
    const black = new Uint8ClampedArray(16);
    for (let i = 3; i < 16; i += 4) black[i] = 255;
    expect(grayFromRGBA(black, 2, 2).mean).toBe(0);
    expect(grayFromRGBA([], 0, 0).mean).toBe(0);
  });
});

describe('bodyBox / framing / visibility', () => {
  const r = rng(3);
  it('bodyBox encloses the landmarks and clamps to 0–1', () => {
    const b = bodyBox(poseAtYaw(0, r))!;
    expect(b.x0).toBeGreaterThanOrEqual(0);
    expect(b.x1).toBeLessThanOrEqual(1);
    expect(b.y1 - b.y0).toBeGreaterThan(0.5);
  });
  it('bodyBox returns null for too few points', () => {
    expect(bodyBox([])).toBeNull();
  });
  it('framingOk rejects cut-off feet and tiny bodies', () => {
    const ok = poseAtYaw(0, r, { scale: 0.6 });
    expect(framingOk(ok)).toBe(true);
    const cut = ok.map((l) => (/ankle/.test(l.name) ? { ...l, y: 0.995 } : l));
    expect(framingOk(cut)).toBe(false);
    expect(framingOk(poseAtYaw(0, r, { scale: 0.25 }))).toBe(false);
    expect(framingOk([])).toBe(false);
  });
  it('keyVisibility is 0 when landmarks are missing', () => {
    expect(keyVisibility([])).toBe(0);
    expect(keyVisibility(poseAtYaw(0, r))).toBeGreaterThan(0.8);
  });
});

// ───────────────────────── end-to-end selection on simulated videos ─────────────────────────
function pick(seed: number, opts: Parameters<typeof simulateVideo>[1] = {}) {
  const { frames, yawOf } = simulateVideo(seed, opts);
  const sel = selectCandidates(scoreFrames(frames));
  return { sel, yawOf, frames };
}
const frontErr = (yawOf: (id: number) => number, id: number) => angDiff(yawOf(id), 0);
const sideErr = (yawOf: (id: number) => number, id: number) => Math.min(angDiff(yawOf(id), 90), angDiff(yawOf(id), 270));

describe('frame selection on simulated turning videos', () => {
  it('picks a true front and a true side from a steady 360° turn', () => {
    const { sel, yawOf } = pick(11);
    expect(sel.front.length).toBeGreaterThan(0);
    expect(sel.side.length).toBeGreaterThan(0);
    expect(frontErr(yawOf, sel.front[0].id)).toBeLessThan(15);
    expect(sideErr(yawOf, sel.side[0].id)).toBeLessThan(18);
  });

  it('still returns the closest front when the user starts turning at once (no hold)', () => {
    for (let seed = 300; seed < 330; seed++) {
      const { sel, yawOf } = pick(seed, { yaw: immediateTurn });
      expect(frontErr(yawOf, sel.front[0].id), `seed ${seed}`).toBeLessThan(25);
    }
  });

  it('prefers sharp frames over motion-blurred ones', () => {
    const { sel, frames } = pick(12, { yaw: uniformTurn, blurAbove: 10, duration: 14 });
    const sharpMedian = median(frames.map((f) => f.sharpness));
    for (const c of [sel.front[0], sel.side[0]]) expect(c.sharpness).toBeGreaterThanOrEqual(sharpMedian * 0.8);
  });

  it('never offers a back view as the front (even when left/right get mislabelled)', () => {
    for (let seed = 100; seed < 160; seed++) {
      const { sel, yawOf } = pick(seed, { swapOnBack: true, yaw: pausingTurn });
      for (const f of sel.front) expect(angDiff(yawOf(f.id), 0), `seed ${seed}`).toBeLessThan(40);
    }
  });

  it('works when the user only turns a quarter (front → side)', () => {
    const { sel, yawOf } = pick(13, { yaw: quarterTurnOnly });
    expect(frontErr(yawOf, sel.front[0].id)).toBeLessThan(20);
    expect(sideErr(yawOf, sel.side[0].id)).toBeLessThan(20);
  });

  it('copes with 30% of frames having no person detected', () => {
    const { sel, yawOf } = pick(14, { dropout: 0.3 });
    expect(frontErr(yawOf, sel.front[0].id)).toBeLessThan(20);
    expect(sideErr(yawOf, sel.side[0].id)).toBeLessThan(20);
  });

  it('warns (instead of crashing) when the person is mostly lost', () => {
    const { sel } = pick(15, { dropout: 0.85 });
    expect(sel.warnings.join(' ')).toMatch(/lost sight|No clear/i);
  });

  it('warns when there is no side-on moment at all', () => {
    const { sel } = pick(16, { yaw: (t, d) => 25 * Math.sin((t / d) * Math.PI) });
    expect(sel.side.length === 0 || sel.warnings.length > 0).toBe(true);
  });

  it('returns empty selections for empty / person-free input', () => {
    expect(selectCandidates(scoreFrames([])).front).toEqual([]);
    const blank = Array.from({ length: 10 }, (_, i) => ({ id: i, t: i, landmarks: [], sharpness: 100, brightness: 0.5 }));
    const sel = selectCandidates(scoreFrames(blank));
    expect(sel.front).toEqual([]);
    expect(sel.side).toEqual([]);
    expect(sel.warnings.length).toBeGreaterThan(0);
  });

  it('is order-independent and handles duplicate timestamps', () => {
    const { frames } = simulateVideo(17);
    const shuffled = [...frames].sort(() => rng(5).next() - 0.5);
    const a = selectCandidates(scoreFrames(frames));
    const b = selectCandidates(scoreFrames(shuffled));
    expect(b.front[0].id).toBe(a.front[0].id);
    const dup = frames.map((f) => ({ ...f, t: Math.floor(f.t) }));
    expect(() => selectCandidates(scoreFrames(dup))).not.toThrow();
  });

  it('keeps candidates apart in time (no near-duplicate frames)', () => {
    const { sel } = pick(18, { duration: 20 });
    for (const list of [sel.front, sel.side]) {
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) expect(Math.abs(list[i].t - list[j].t)).toBeGreaterThanOrEqual(0.39);
    }
  });

  it('rejects over- and under-exposed frames when better ones exist', () => {
    const { frames, yawOf } = simulateVideo(19);
    const dark = frames.map((f) => (angDiff(yawOf(f.id), 0) < 10 && f.t < 3 ? { ...f, brightness: 0.03 } : f));
    const sel = selectCandidates(scoreFrames(dark));
    const best = sel.front[0];
    expect(best.brightness).toBeGreaterThan(0.18);
  });
});

describe('frame selection: 400 random videos (aggressive)', () => {
  const N = 400;
  const results = { frontOk: 0, sideOk: 0, total: 0, noFront: 0, noSide: 0 };
  it(`front within 15° in ≥98% and side within 18° in ≥97% of ${N} varied videos`, () => {
    const r = rng(2024);
    for (let i = 0; i < N; i++) {
      const yaw = [uniformTurn, pausingTurn][Math.floor(r.next() * 2)];
      const { sel, yawOf } = pick(5000 + i, {
        yaw,
        duration: 9 + r.next() * 14,
        noise: 0.002 + r.next() * 0.012,
        zNoise: 0.01 + r.next() * 0.05,
        scale: 0.45 + r.next() * 0.23,
        cx: 0.35 + r.next() * 0.3,
        dropout: r.next() * 0.25,
        swapOnBack: r.next() < 0.5,
        blurAbove: 40 + r.next() * 80,
      });
      results.total++;
      if (!sel.front.length) results.noFront++;
      else if (frontErr(yawOf, sel.front[0].id) < 15) results.frontOk++;
      if (!sel.side.length) results.noSide++;
      else if (sideErr(yawOf, sel.side[0].id) < 18) results.sideOk++;
    }
    // eslint-disable-next-line no-console
    console.log('random-video results', results);
    expect(results.frontOk / N).toBeGreaterThanOrEqual(0.98);
    expect(results.sideOk / N).toBeGreaterThanOrEqual(0.97);
  });
});

// ───────────────────────── fuzzing ─────────────────────────
describe('fuzz: arbitrary garbage never throws', () => {
  const r = rng(99);
  const weird = [NaN, Infinity, -Infinity, -1, 2, 0, 1e9, undefined, null];
  const randomLandmarks = (): NamedLandmark[] =>
    ['nose', 'left_shoulder', 'right_shoulder', 'left_hip', 'right_hip', 'left_knee', 'right_knee', 'left_ankle', 'right_ankle']
      .filter(() => r.next() > 0.15)
      .map((name) => {
        const pick = () => (r.next() < 0.2 ? (weird[Math.floor(r.next() * weird.length)] as number) : r.next());
        return { name, x: pick(), y: pick(), z: pick(), visibility: pick() };
      });
  it('scoreFrames + selectCandidates on 300 random frames', () => {
    const frames = Array.from({ length: 300 }, (_, id) => ({
      id,
      t: r.next() * 20,
      landmarks: randomLandmarks(),
      sharpness: r.next() < 0.1 ? NaN : r.next() * 500,
      brightness: r.next() < 0.1 ? Infinity : r.next(),
    }));
    expect(() => {
      const sel = selectCandidates(scoreFrames(frames));
      for (const f of [...sel.front, ...sel.side]) expect(Number.isFinite(f.quality)).toBe(true);
    }).not.toThrow();
  });
  it('percentile / median ignore non-finite values', () => {
    expect(median([1, 2, NaN, 3, Infinity])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(percentile([], 0.5)).toBe(0);
    expect(percentile([5], 0.9)).toBe(5);
  });
});

// ───────────────────────── Gemini response parsing ─────────────────────────
describe('parseFramePick', () => {
  const ids = { front: ['F1', 'F2', 'F3', 'F4'], side: ['S1', 'S2', 'S3', 'S4'] };
  it('parses clean JSON', () => {
    expect(parseFramePick('{"front":["F2","F1"],"side":["S3"],"issues":["loose shirt"]}', ids)).toEqual({
      front: ['F2', 'F1'],
      side: ['S3'],
      issues: ['loose shirt'],
    });
  });
  it('parses fenced JSON and JSON inside prose', () => {
    expect(parseFramePick('```json\n{"front":["F1"],"side":["S2"]}\n```', ids)?.front).toEqual(['F1']);
    expect(parseFramePick('Sure! Here you go: {"front":["f3"],"side":["s1"],"issues":[]} Hope that helps.', ids)?.front).toEqual(['F3']);
  });
  it('drops unknown ids, duplicates and non-strings; ignores case', () => {
    const p = parseFramePick('{"front":["F9","f2","F2",7,null,"F1"],"side":["S5","S1"]}', ids)!;
    expect(p.front).toEqual(['F2', 'F1']);
    expect(p.side).toEqual(['S1']);
  });
  it('returns null for garbage', () => {
    for (const bad of ['', '   ', 'no json here', '{', '[]', '{"front":[],"side":[]}', '{"front":["Z9"],"side":["Q1"]}', null, undefined, 42, {}]) {
      expect(parseFramePick(bad as unknown, ids)).toBeNull();
    }
  });
  it('caps and trims issues', () => {
    const issues = Array.from({ length: 10 }, (_, i) => ' issue ' + i + ' '.repeat(3));
    const p = parseFramePick(JSON.stringify({ front: ['F1'], side: [], issues: [...issues, 5, null, 'x'.repeat(500)] }), ids)!;
    expect(p.issues.length).toBeLessThanOrEqual(5);
    expect(p.issues.every((s) => s.length <= 200)).toBe(true);
  });
  it('fuzz: random strings never throw', () => {
    const r = rng(7);
    for (let i = 0; i < 500; i++) {
      const s = Array.from({ length: Math.floor(r.next() * 60) }, () => String.fromCharCode(32 + Math.floor(r.next() * 95))).join('');
      expect(() => parseFramePick(s, ids)).not.toThrow();
    }
  });
});

describe('applyPick', () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
  const label = (c: { id: number }) => 'F' + c.id;
  it('puts Gemini’s choices first, then the rest in local order', () => {
    expect(applyPick(items, ['F3', 'F1'], label).map((c) => c.id)).toEqual([3, 1, 2, 4]);
  });
  it('ignores unknown labels and keeps everything', () => {
    expect(applyPick(items, ['F9'], label).map((c) => c.id)).toEqual([1, 2, 3, 4]);
    expect(applyPick(items, [], label)).toHaveLength(4);
    expect(applyPick([], ['F1'], label)).toEqual([]);
  });
});

// ───────────────────────── consensus ─────────────────────────
describe('consensusMeasurements', () => {
  it('takes the median and is robust to an outlier pair', () => {
    const c = consensusMeasurements([
      { chest: 100, waist: 90, hip: 102 },
      { chest: 101, waist: 91, hip: 101 },
      { chest: 99, waist: 89, hip: 103 },
      { chest: 140, waist: 60, hip: 150 }, // a bad pair
    ])!;
    expect(c.values.chest).toBeGreaterThanOrEqual(100);
    expect(c.values.chest).toBeLessThanOrEqual(101);
    expect(c.sets).toBe(4);
  });
  it('reports tight agreement as high and wild disagreement as low', () => {
    const tight = consensusMeasurements([{ chest: 100, waist: 90 }, { chest: 100.5, waist: 90.4 }, { chest: 99.6, waist: 89.8 }])!;
    expect(agreementNote(tight)!.level).toBe('high');
    const loose = consensusMeasurements([{ chest: 80, waist: 70 }, { chest: 100, waist: 90 }, { chest: 120, waist: 110 }])!;
    expect(agreementNote(loose)!.level).toBe('low');
  });
  it('ignores NaN, negatives and empty sets; returns null when nothing is usable', () => {
    expect(consensusMeasurements([])).toBeNull();
    expect(consensusMeasurements([{}, {}])).toBeNull();
    const c = consensusMeasurements([{ chest: NaN, waist: -5 }, { chest: 100, waist: 90 }])!;
    expect(c.values).toEqual({ chest: 100, waist: 90 });
  });
  it('a single set has no spread and no agreement note', () => {
    const c = consensusMeasurements([{ chest: 100 }])!;
    expect(c.maxGirthSpread).toBe(0);
    expect(agreementNote(c)).toBeNull();
  });
});
