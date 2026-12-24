/** Validation and prompt for the Gemini "which frame is best?" call. Pure, so it can be tested. */

export interface FrameCandidate {
  /** F1..F5 are meant to be front-facing, S1..S5 side-on. */
  id: string;
  /** JPEG data URL (a small thumbnail). */
  image: string;
  yawDeg: number;
}

export type FrameRequestResult = { ok: true; candidates: FrameCandidate[] } | { ok: false; error: string };

const MAX_IMAGE_CHARS = 160_000; // ~120 KB of JPEG per thumbnail
const MAX_TOTAL_CHARS = 1_000_000;
const DATA_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

export function validateFrameRequest(body: unknown): FrameRequestResult {
  const list = (body as { candidates?: unknown } | null)?.candidates;
  if (!Array.isArray(list)) return { ok: false, error: 'candidates must be a list.' };
  if (list.length < 2 || list.length > 10) return { ok: false, error: 'Send between 2 and 10 candidate frames.' };

  const seen = new Set<string>();
  const out: FrameCandidate[] = [];
  let total = 0;
  for (const raw of list) {
    const c = raw as { id?: unknown; image?: unknown; yawDeg?: unknown };
    if (typeof c?.id !== 'string' || !/^[FS][1-5]$/.test(c.id)) return { ok: false, error: 'Invalid frame id.' };
    if (seen.has(c.id)) return { ok: false, error: 'Duplicate frame id.' };
    seen.add(c.id);
    if (typeof c.image !== 'string' || c.image.length > MAX_IMAGE_CHARS || !DATA_URL.test(c.image)) {
      return { ok: false, error: 'Frames must be small JPEG data URLs.' };
    }
    total += c.image.length;
    if (total > MAX_TOTAL_CHARS) return { ok: false, error: 'Frames are too large.' };
    const yaw = typeof c.yawDeg === 'number' && Number.isFinite(c.yawDeg) ? Math.max(-360, Math.min(360, Math.round(c.yawDeg))) : 0;
    out.push({ id: c.id, image: c.image, yawDeg: yaw });
  }
  if (!out.some((c) => c.id.startsWith('F')) || !out.some((c) => c.id.startsWith('S'))) {
    return { ok: false, error: 'Include at least one front (F) and one side (S) frame.' };
  }
  return { ok: true, candidates: out };
}

export const FRAME_PICK_PROMPT = `You are choosing the best frames from a video of a person slowly turning on the spot, so that body measurements can be taken for a tailor.

Frames labelled F1, F2… are meant to be FRONT-facing (the person faces the camera). Frames labelled S1, S2… are meant to be SIDE-on (a true profile).

For each group, rank the usable frames from best to worst. A good frame:
- shows the whole body from head to feet, nothing cropped
- the person is standing upright and still (no motion blur, not mid-step)
- is a TRUE front or TRUE profile — not turned three-quarters
- arms are relaxed and slightly away from the torso, not crossing or hiding it
- is in focus and reasonably lit

Leave a frame out of the ranking if it shows the person's BACK, is blurred, cropped, strongly angled, or the body is hidden.

Also list up to 3 short "issues" that would reduce measurement accuracy, such as baggy clothing hiding the body shape, arms pressed against the torso, very dark lighting, or hair/objects hiding the neck. Use an empty list if there are none.

Reply with JSON only: {"front": ["F2","F1"], "side": ["S1"], "issues": []}. Use only labels that were provided.`;

export const FRAME_PICK_SCHEMA = {
  type: 'object',
  properties: {
    front: { type: 'array', items: { type: 'string' } },
    side: { type: 'array', items: { type: 'string' } },
    issues: { type: 'array', items: { type: 'string' } },
  },
  required: ['front', 'side', 'issues'],
};
