// Run: npx tsx tests/height.test.ts
import assert from 'node:assert/strict';
import { estimateHeight, combineAiRuns, REFERENCES, type ReferenceId, type AiPoints } from '../lib/height-reference';

let seed = 7;
const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const gauss = (sd: number) => sd * Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());

/** Level pinhole camera. depthGap = how many cm the object is in front of the body. */
function shoot(height: number, ref: ReferenceId, dist: number, imgH: number, noise: number, depthGap = 0) {
  const f = imgH * 0.72; // about a phone's 1x lens in portrait
  const P = (x: number, y: number, z: number) => ({ x: 1500 + (f * x) / z + gauss(noise), y: imgH / 2 - (f * (y - 100)) / z + gauss(noise) });
  const angle = rand() * Math.PI; // the object may be held at any in-plane angle
  const half = REFERENCES[ref].spanCm / 2;
  const [cx, cy, dx, dy, z] = [35, height * 0.82, Math.cos(angle) * half, Math.sin(angle) * half, dist - depthGap];
  return { refA: P(cx - dx, cy - dy, z), refB: P(cx + dx, cy + dy, z), head: P(0, height, dist), feet: P(0, 0, dist) };
}

// Exact points must give the exact height, for every object, height and distance.
for (const ref of Object.keys(REFERENCES) as ReferenceId[])
  for (let h = 105; h <= 225; h += 5)
    for (const d of [250, 300, 400])
      assert.ok(Math.abs(estimateHeight(shoot(h, ref, d, 4000, 0), ref)!.heightCm - h) < 0.2, `${ref} ${h} ${d}`);

// Careless taps (3px spread per point): report the 95th-percentile error.
console.log('95% of simulated readings are within (cm), 3m away:');
for (const imgH of [4000, 1600])
  for (const ref of Object.keys(REFERENCES) as ReferenceId[]) {
    const errors: number[] = [];
    for (let i = 0; i < 5000; i++) {
      const h = 150 + rand() * 45;
      const e = estimateHeight(shoot(h, ref, 300, imgH, 3), ref);
      if (e) errors.push(Math.abs(e.heightCm - h));
    }
    errors.sort((a, b) => a - b);
    console.log(`  ${imgH}px photo, ${ref}: ${errors[Math.floor(errors.length * 0.95)].toFixed(1)}`);
  }
const off = estimateHeight(shoot(170, 'a4', 300, 4000, 0, 12), 'a4')!;
console.log(`Object 12cm in front of the body: 170cm reads ${off.heightCm}`);

// Upright preset: exact points give the exact height using the long side.
for (const [ref, cm] of [['a4', 29.7], ['naira', 15.1], ['atm', 8.56]] as const) {
  const px = cm * 10; // 10 px per cm
  const e = estimateHeight({ refA: { x: 0, y: 0 }, refB: { x: 0, y: px }, head: { x: 0, y: 0 }, feet: { x: 0, y: 1700 } }, ref, 'upright');
  assert.ok(Math.abs(e!.heightCm - 170) < 0.1, ref);
}

// Bad input never produces a number.
const good = shoot(170, 'a4', 300, 4000, 0);
assert.equal(estimateHeight({ ...good, refB: good.refA }, 'a4'), null);
assert.equal(estimateHeight({ ...good, head: good.feet, feet: good.head }, 'a4'), null);
assert.equal(estimateHeight({ ...good, feet: { x: 0, y: NaN } }, 'a4'), null);
assert.equal(estimateHeight(good, 'atm'), null); // wrong object chosen: not a human height

// Combining AI runs.
const run = (x: number, extra: Partial<AiPoints> = {}): AiPoints => ({
  usable: true, refA: { x, y: 0.3 }, refB: { x: x + 0.1, y: 0.4 }, head: { x: 0.5, y: 0.1 }, feet: { x: 0.5, y: 0.9 }, ...extra,
});
const swapped = run(0.2, { refA: run(0.2).refB, refB: run(0.2).refA });
assert.equal(combineAiRuns([run(0.2), swapped, run(0.21)])!.refA.x, 0.2);
assert.equal(combineAiRuns([run(0.2), run(0.2, { usable: false }), run(0.2, { usable: false })]), null);
assert.equal(combineAiRuns([run(0.2, { head: { x: 500, y: 100 } })]), null);
assert.equal(combineAiRuns([]), null);
console.log('All height tests passed');
