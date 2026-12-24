import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@/lib/supabase/server';
import { allowRequest } from '@/lib/rate-limit';
import { FRAME_PICK_PROMPT, FRAME_PICK_SCHEMA, validateFrameRequest } from '@/lib/frame-request';
import { parseFramePick } from '@/lib/video-frames';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 1_500_000;

/**
 * Asks Gemini which of the shortlisted video frames are best. This only re-ranks frames the phone
 * already vetted, so any failure here is harmless: the client falls back to its own ranking.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Too large.' }, { status: 413 });
  }
  if (!(await allowRequest(supabase, user.id, 'frames', 20))) {
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const valid = validateFrameRequest(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || process.env.MEASURE_USE_GEMINI === 'false') {
    return NextResponse.json({ front: [], side: [], issues: [], skipped: true });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [{ text: FRAME_PICK_PROMPT }];
    for (const c of valid.candidates) {
      parts.push({ text: `Frame ${c.id} (estimated turn angle ${c.yawDeg}° from facing the camera):` });
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: c.image.replace(/^data:image\/jpeg;base64,/, '') } });
    }
    const model = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
    const fallback = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3-flash-preview';
    const config = { responseMimeType: 'application/json', responseSchema: FRAME_PICK_SCHEMA, temperature: 0 };
    const contents = [{ role: 'user' as const, parts }];

    let response;
    try {
      response = await ai.models.generateContent({ model, contents, config });
    } catch {
      response = await ai.models.generateContent({ model: fallback, contents, config });
    }

    const ids = {
      front: valid.candidates.filter((c) => c.id.startsWith('F')).map((c) => c.id),
      side: valid.candidates.filter((c) => c.id.startsWith('S')).map((c) => c.id),
    };
    const pick = parseFramePick(response.text, ids);
    if (!pick) return NextResponse.json({ front: [], side: [], issues: [], skipped: true });
    return NextResponse.json(pick);
  } catch (err) {
    console.error('frame pick failed', err);
    return NextResponse.json({ error: 'Frame check unavailable.' }, { status: 502 });
  }
}
