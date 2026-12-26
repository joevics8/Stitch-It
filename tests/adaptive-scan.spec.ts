import { describe, expect, it } from 'vitest';
import { adaptiveScan, planCoarseTimes, planRefineTimes, scoreFrames, selectCandidates } from '@/lib/video-frames';
import { angDiff, immediateTurn, makeSampler, pausingTurn, quarterTurnOnly, rng, uniformTurn } from './helpers/synthetic';

describe('planCoarseTimes', () => {
  it.each([0, -1, NaN, Infinity])('returns [] for duration %s', (d) => expect(planCoarseTimes(d)).toEqual([]));
  it('is sorted, in range, and the requested size', () => {
    for (const d of [1, 4, 10, 15, 30, 120]) {
      const t = planCoarseTimes(d, 7);
      expect(t.length).toBeLessThanOrEqual(7);
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
      t.forEach((x) => {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(d);
      });
    }
    expect(planCoarseTimes(15, 7)).toHaveLength(7);
  });
  it('clamps silly counts', () => {
    expect(planCoarseTimes(15, 0).length).toBe(1);
    expect(planCoarseTimes(15, 9999).length).toBeLessThanOrEqual(24);
  });
});

describe('planRefineTimes', () => {
  const lm = (yaw: number) => ({ id: 0, t: 0 }) as never && yaw;
  it('returns nothing when nobody was found', async () => {
    const { sampler, duration } = makeSampler(1, { dropout: 1 });
    const frames = await adaptiveScan(duration, sampler);
    expect(frames.length).toBe(7); // coarse only: no wasted refinement
    expect(lm(0)).toBe(0);
  });
  it('never repeats a time, stays in range and keeps clear of existing samples', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { sampler, duration } = makeSampler(seed);
      const frames = await adaptiveScan(duration, sampler);
      const times = frames.map((f) => f.t);
      for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1], `seed ${seed}`).toBeGreaterThanOrEqual(0.149);
      times.forEach((t) => {
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThanOrEqual(duration);
      });
    }
  });
  it('rejects bad options safely', () => {
    expect(planRefineTimes([], { step: 0, lo: 0, hi: 10, existing: [] })).toEqual([]);
    expect(planRefineTimes([], { step: 2, lo: 5, hi: 5, existing: [] })).toEqual([]);
    expect(planRefineTimes([], { step: NaN, lo: 0, hi: 10, existing: [] })).toEqual([]);
  });
});

describe('adaptiveScan frame budget', () => {
  it('looks at about 15 frames, not 48, on a normal video', async () => {
    const counts: number[] = [];
    for (let seed = 1; seed <= 100; seed++) {
      const { sampler, duration, state } = makeSampler(seed);
      await adaptiveScan(duration, sampler);
      counts.push(state.calls);
    }
    expect(Math.max(...counts)).toBeLessThanOrEqual(15);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(7);
  });
  it('gives up quickly when nobody is in the video (7 frames, no dense scan)', async () => {
    const { sampler, duration, state } = makeSampler(3, { dropout: 1 });
    await adaptiveScan(duration, sampler);
    expect(state.calls).toBe(7);
  });
  it('even a patchy video is capped below the old 48 frames', async () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { sampler, duration, state } = makeSampler(seed, { dropout: 0.85 });
      await adaptiveScan(duration, sampler);
      expect(state.calls, `seed ${seed}`).toBeLessThanOrEqual(7 + 8 + 24);
    }
  });
  it('scans more only when it has to: person visible in few frames', async () => {
    const normal = makeSampler(21, { dropout: 0 });
    const patchy = makeSampler(21, { dropout: 0.6 });
    await adaptiveScan(normal.duration, normal.sampler);
    await adaptiveScan(patchy.duration, patchy.sampler);
    expect(patchy.state.calls).toBeGreaterThanOrEqual(normal.state.calls);
  });
  it('honours stop requests immediately', async () => {
    const { sampler, duration, state } = makeSampler(5);
    let n = 0;
    const frames = await adaptiveScan(duration, sampler, { shouldStop: () => ++n > 3 });
    expect(state.calls).toBeLessThanOrEqual(3);
    expect(frames.length).toBeLessThanOrEqual(3);
  });
  it('reports progress that never exceeds its own total', async () => {
    const { sampler, duration } = makeSampler(8);
    const seen: [number, number][] = [];
    await adaptiveScan(duration, sampler, { onProgress: (d, t) => seen.push([d, t]) });
    expect(seen.length).toBeGreaterThan(5);
    for (const [d, t] of seen) expect(d).toBeLessThanOrEqual(t);
    for (let i = 1; i < seen.length; i++) expect(seen[i][0]).toBe(seen[i - 1][0] + 1);
  });
  it('copes with an empty or tiny video', async () => {
    const { sampler } = makeSampler(2);
    expect(await adaptiveScan(0, sampler)).toEqual([]);
    expect((await adaptiveScan(2, sampler)).length).toBeGreaterThan(0);
  });
});

describe('accuracy with ~15 frames (same 400 random videos as before)', () => {
  it('front within 15° and side within 18° in ≥98% / ≥97%', async () => {
    const r = rng(2024);
    const N = 400;
    let frontOk = 0;
    let sideOk = 0;
    let noFront = 0;
    let noSide = 0;
    let calls = 0;
    const yawFns = [uniformTurn, pausingTurn];
    for (let i = 0; i < N; i++) {
      const yaw = yawFns[Math.floor(r.next() * 2)];
      const { sampler, duration, state, yawAt } = makeSampler(5000 + i, {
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
      const frames = await adaptiveScan(duration, sampler);
      calls += state.calls;
      const sel = selectCandidates(scoreFrames(frames));
      if (!sel.front.length) noFront++;
      else if (angDiff(yawAt(sel.front[0].t), 0) < 15) frontOk++;
      if (!sel.side.length) noSide++;
      else if (Math.min(angDiff(yawAt(sel.side[0].t), 90), angDiff(yawAt(sel.side[0].t), 270)) < 18) sideOk++;
    }
    // eslint-disable-next-line no-console
    console.log('adaptive results', { frontOk, sideOk, noFront, noSide, avgFrames: (calls / N).toFixed(1) });
    expect(frontOk / N).toBeGreaterThanOrEqual(0.985);
    expect(sideOk / N).toBeGreaterThanOrEqual(0.985);
    expect(calls / N).toBeLessThanOrEqual(16);
  });

  it('still finds good frames when the user turns at once, or only a quarter', async () => {
    for (const [name, yaw] of [['immediate', immediateTurn], ['quarter', quarterTurnOnly]] as const) {
      let ok = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const { sampler, duration, yawAt } = makeSampler(900 + seed, { yaw, duration: 14 });
        const sel = selectCandidates(scoreFrames(await adaptiveScan(duration, sampler)));
        if (sel.front.length && sel.side.length && angDiff(yawAt(sel.front[0].t), 0) < 30 && Math.min(angDiff(yawAt(sel.side[0].t), 90), angDiff(yawAt(sel.side[0].t), 270)) < 30) ok++;
      }
      expect(ok / 40, name).toBeGreaterThanOrEqual(0.9);
    }
  });
});
