import { describe, expect, it } from 'vitest';
import { COUNTDOWN, MAX_SECONDS, MIN_SECONDS, SCRIPT, cueAt } from '@/lib/video-script';

describe('turning-video script', () => {
  it('starts at 0 s and is strictly increasing', () => {
    expect(SCRIPT[0].at).toBe(0);
    for (let i = 1; i < SCRIPT.length; i++) expect(SCRIPT[i].at).toBeGreaterThan(SCRIPT[i - 1].at);
  });
  it('holds still facing the camera at the START for ≥ 2.5 s (gives sharp front frames)', () => {
    expect(SCRIPT[0].speech).toMatch(/face the camera/i);
    expect(SCRIPT[1].at - SCRIPT[0].at).toBeGreaterThanOrEqual(2.5);
  });
  it('holds still facing the camera at the END for ≥ 2 s', () => {
    const last = SCRIPT[SCRIPT.length - 1];
    expect(last.speech).toMatch(/face the camera/i);
    expect(MAX_SECONDS - last.at).toBeGreaterThanOrEqual(2);
  });
  it('includes a side-on moment and a slow pace (≤ 120° per 3 s)', () => {
    expect(SCRIPT.some((c) => /side/i.test(c.text))).toBe(true);
    // 360° across the middle cues: first turn cue to last turn cue.
    const turnSpan = SCRIPT[SCRIPT.length - 1].at - SCRIPT[1].at; // seconds to complete the turn
    expect(360 / turnSpan).toBeLessThanOrEqual(45); // deg/s — slow enough to avoid heavy blur
  });
  it('can be stopped early only after enough footage, and always fits the cap', () => {
    expect(MIN_SECONDS).toBeGreaterThanOrEqual(8);
    expect(MAX_SECONDS).toBeGreaterThan(MIN_SECONDS);
    expect(MAX_SECONDS).toBeLessThanOrEqual(20);
    expect(COUNTDOWN).toBeGreaterThanOrEqual(3);
  });
  it('cueAt is monotonic and safe for odd input', () => {
    let prev = -1;
    for (let t = 0; t <= 20; t += 0.25) {
      const c = cueAt(t);
      expect(c.at).toBeGreaterThanOrEqual(prev);
      prev = c.at;
    }
    for (const bad of [-5, NaN, Infinity, -Infinity]) expect(() => cueAt(bad)).not.toThrow();
    expect(cueAt(-5)).toBe(SCRIPT[0]);
    expect(cueAt(NaN)).toBe(SCRIPT[0]);
    expect(cueAt(1000)).toBe(SCRIPT[SCRIPT.length - 1]);
  });
});
