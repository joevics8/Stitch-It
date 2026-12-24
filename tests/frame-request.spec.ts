import { describe, expect, it } from 'vitest';
import { FRAME_PICK_PROMPT, validateFrameRequest } from '@/lib/frame-request';
import { rng } from './helpers/synthetic';

const img = (n = 100) => 'data:image/jpeg;base64,' + 'A'.repeat(n);
const ok = (extra: object[] = []) => ({ candidates: [{ id: 'F1', image: img(), yawDeg: 3 }, { id: 'S1', image: img(), yawDeg: 88 }, ...extra] });

describe('validateFrameRequest', () => {
  it('accepts a normal request', () => {
    const r = validateFrameRequest(ok([{ id: 'F2', image: img(), yawDeg: 9 }]));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.candidates).toHaveLength(3);
  });
  it('rounds and clamps yaw; defaults bad yaw to 0', () => {
    const r = validateFrameRequest({ candidates: [{ id: 'F1', image: img(), yawDeg: 12.6 }, { id: 'S1', image: img(), yawDeg: NaN }, { id: 'S2', image: img(), yawDeg: 99999 }] });
    expect(r.ok && r.candidates.map((c) => c.yawDeg)).toEqual([13, 0, 360]);
  });
  it.each([
    ['null', null],
    ['no candidates', {}],
    ['not an array', { candidates: 'x' }],
    ['too few', { candidates: [{ id: 'F1', image: img() }] }],
    ['too many', { candidates: Array.from({ length: 11 }, (_, i) => ({ id: 'F' + ((i % 5) + 1), image: img() })) }],
    ['bad id', { candidates: [{ id: 'X1', image: img() }, { id: 'S1', image: img() }] }],
    ['id out of range', { candidates: [{ id: 'F9', image: img() }, { id: 'S1', image: img() }] }],
    ['duplicate id', { candidates: [{ id: 'F1', image: img() }, { id: 'F1', image: img() }] }],
    ['png not jpeg', { candidates: [{ id: 'F1', image: 'data:image/png;base64,AAAA' }, { id: 'S1', image: img() }] }],
    ['not a data url', { candidates: [{ id: 'F1', image: 'https://evil.example/x.jpg' }, { id: 'S1', image: img() }] }],
    ['script payload', { candidates: [{ id: 'F1', image: 'data:image/jpeg;base64,<script>' }, { id: 'S1', image: img() }] }],
    ['oversized image', { candidates: [{ id: 'F1', image: img(200_000) }, { id: 'S1', image: img() }] }],
    ['only fronts', { candidates: [{ id: 'F1', image: img() }, { id: 'F2', image: img() }] }],
    ['only sides', { candidates: [{ id: 'S1', image: img() }, { id: 'S2', image: img() }] }],
  ])('rejects: %s', (_n, body) => {
    expect(validateFrameRequest(body).ok).toBe(false);
  });
  it('rejects when the total payload is too big', () => {
    const big = Array.from({ length: 8 }, (_, i) => ({ id: (i < 4 ? 'F' : 'S') + ((i % 4) + 1), image: img(150_000) }));
    expect(validateFrameRequest({ candidates: big }).ok).toBe(false);
  });
  it('fuzz: arbitrary JSON never throws', () => {
    const r = rng(42);
    const vals: unknown[] = [null, undefined, 0, -1, NaN, 'x', '', [], {}, true, { id: 'F1' }, { image: img() }, { candidates: [null] }, { candidates: [[], 5, 'a'] }];
    for (let i = 0; i < 500; i++) {
      const body = r.next() < 0.5 ? vals[Math.floor(r.next() * vals.length)] : { candidates: Array.from({ length: Math.floor(r.next() * 6) }, () => vals[Math.floor(r.next() * vals.length)]) };
      expect(() => validateFrameRequest(body)).not.toThrow();
    }
  });
});

describe('prompt', () => {
  it('tells the model how to treat back views and to answer in JSON', () => {
    expect(FRAME_PICK_PROMPT).toMatch(/BACK/);
    expect(FRAME_PICK_PROMPT).toMatch(/JSON only/);
  });
});
