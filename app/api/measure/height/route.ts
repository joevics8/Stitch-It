import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@/lib/supabase/server';
import { allowRequest } from '@/lib/rate-limit';
import { combineAiRuns, referenceSpan, REFERENCES, type AiPoints, type ReferenceId } from '@/lib/height-reference';

export const runtime = 'nodejs';

const point = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] };
const SCHEMA = {
  type: 'object',
  properties: { usable: { type: 'boolean' }, issue: { type: 'string' }, refA: point, refB: point, head: point, feet: point },
  required: ['usable', 'refA', 'refB', 'head', 'feet'],
};

/** An independent second reading: the model only locates points, the app does the arithmetic. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  if (Number(req.headers.get('content-length') ?? 0) > 8 * 1024 * 1024) {
    return NextResponse.json({ error: 'Photo too large.' }, { status: 413 });
  }

  const body = await req.json().catch(() => null);
  const image = typeof body?.image === 'string' ? body.image.match(/^data:(image\/[a-z]+);base64,(.+)$/) : null;
  const reference = REFERENCES[body?.reference as ReferenceId];
  const hold = body?.hold === 'upright' ? 'upright' : 'diagonal';
  if (!image || !reference) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || process.env.MEASURE_USE_GEMINI === 'false') {
    return NextResponse.json({ error: 'AI check is not configured.' }, { status: 503 });
  }
  if (!(await allowRequest(supabase, user.id, 'height', 15))) {
    return NextResponse.json({ error: 'Hourly AI check limit reached.' }, { status: 429 });
  }

  const prompt = `The photo shows a standing person holding a reference object: ${reference.label}.
Locate these points. Give x and y as fractions of image width and height, from 0 to 1, origin top-left.
refA and refB: ${referenceSpan(body.reference as ReferenceId, hold).mark} of the reference object.
head: the top of the person's head (skull or hair). feet: the floor contact point under the heels.
Set usable=false, with a short plain-English issue, if the object or the whole body is not visible, the person is not standing straight, or the object is clearly angled away from the camera. Never guess hidden points.`;

  const ai = new GoogleGenAI({ apiKey });
  const request = {
    contents: [{ role: 'user' as const, parts: [{ text: prompt }, { inlineData: { mimeType: image[1], data: image[2] } }] }],
    config: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.2 },
  };
  const run = async (): Promise<AiPoints> => {
    let res;
    try {
      res = await ai.models.generateContent({ model: process.env.GEMINI_HEIGHT_MODEL || 'gemini-3.8-flash', ...request });
    } catch {
      res = await ai.models.generateContent({ model: process.env.GEMINI_HEIGHT_FALLBACK_MODEL || 'gemini-3.5-flash-lite', ...request });
    }
    return JSON.parse(res.text ?? '') as AiPoints;
  };

  const settled = await Promise.allSettled([run(), run(), run()]);
  const runs = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (runs.length === 0) return NextResponse.json({ error: 'AI check failed.' }, { status: 502 });

  const points = combineAiRuns(runs);
  return NextResponse.json(
    points ? { points } : { points: null, issue: runs.find((r) => r.issue)?.issue ?? 'The AI could not read this photo.' }
  );
}
