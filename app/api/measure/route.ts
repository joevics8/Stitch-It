import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { readFile } from 'fs/promises';
import path from 'path';
import { validateMeasurements } from '@/lib/measurement-validation';
import { createClient } from '@/lib/supabase/server';
import { applyCalibration } from '@/lib/calibration';

export const runtime = 'nodejs';

interface LandmarkPoint {
  name: string;
  x: number;
  y: number;
  z: number;
  visibility: number;
}

interface PoseInput {
  image: string; // data URL
  landmarks: LandmarkPoint[];
}

interface MeasureRequestBody {
  heightCm: number;
  front: PoseInput;
  side: PoseInput;
  /** Silhouette-derived measurements (cm) computed on-device; the primary source when present. */
  geometric?: Record<string, number>;
}

function dataUrlToInlineData(dataUrl: string) {
  const match = dataUrl.match(/^data:(.+?);base64,(.+)$/);
  if (!match) throw new Error('Invalid image data URL');
  return { mimeType: match[1], data: match[2] };
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    unit: { type: 'string', enum: ['cm'] },
    measurements: {
      type: 'object',
      properties: {
        shoulder_width: { type: 'number' },
        chest: { type: 'number' },
        waist: { type: 'number' },
        hip: { type: 'number' },
        sleeve_length: { type: 'number' },
        inseam: { type: 'number' },
        neck: { type: 'number' },
      },
      required: ['shoulder_width', 'chest', 'waist', 'hip', 'sleeve_length', 'inseam', 'neck'],
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    notes: { type: 'string' },
  },
  required: ['unit', 'measurements', 'confidence'],
};

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_REQUESTS_PER_HOUR = 10;

export async function POST(req: NextRequest) {
  // Only signed-in users may spend AI credit, and not unboundedly.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Please sign in to get measured.' }, { status: 401 });
  }

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Those photos are too large. Please try again.' }, { status: 413 });
  }

  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await supabase
    .from('api_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('endpoint', 'measure')
    .gte('created_at', since);
  if ((count ?? 0) >= MAX_REQUESTS_PER_HOUR) {
    return NextResponse.json(
      { error: 'You have reached the hourly limit for measurements. Please try again later.' },
      { status: 429 }
    );
  }
  await supabase.from('api_usage').insert({ user_id: user.id, endpoint: 'measure' });

  let body: MeasureRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const { heightCm, front, side } = body ?? {};
  if (!heightCm || !front?.image || !side?.image) {
    return NextResponse.json({ error: 'heightCm, front, and side are all required.' }, { status: 400 });
  }

  const geometric = sanitizeGeometric(body.geometric);
  const apiKey = process.env.GEMINI_API_KEY;
  const useGemini = Boolean(apiKey) && process.env.MEASURE_USE_GEMINI !== 'false';

  if (!geometric && !useGemini) {
    return NextResponse.json({ error: 'Measurement is not configured on the server.' }, { status: 500 });
  }

  try {
    const ai = useGemini ? await estimateWithGemini(apiKey!, heightCm, front, side) : null;

    if (!geometric && !ai) {
      return NextResponse.json({ error: 'Failed to estimate measurements. Please try again.' }, { status: 502 });
    }

    const raw: Record<string, number> = geometric ?? ai!.measurements;
    const calibrated = geometric ? applyCalibration(raw) : raw;
    const warnings: string[] = [];
    const notes: string[] = [];

    // Cross-check the two independent methods on the measurements they share.
    let disagreements = 0;
    let compared = 0;
    if (geometric && ai) {
      for (const key of Object.keys(ai.measurements)) {
        const g = calibrated[key];
        const a = ai.measurements[key];
        if (!g || !a) continue;
        compared++;
        if (Math.abs(g - a) / Math.max(g, a) > 0.15) {
          disagreements++;
          warnings.push(`${key.replace(/_/g, ' ')}: photo geometry says ${g}cm, the AI check says ${a}cm`);
        }
      }
    }

    const validation = validateMeasurements(calibrated, heightCm);
    warnings.push(...validation.warnings);

    let confidence: 'low' | 'medium' | 'high';
    if (warnings.length > 0 || disagreements > 0) confidence = 'low';
    else if (geometric && ai && compared > 0) confidence = ai.confidence === 'low' ? 'medium' : 'high';
    else confidence = ai?.confidence === 'high' ? 'medium' : (ai?.confidence ?? 'medium');

    if (geometric) {
      notes.push('Measured from your body outline in both photos.');
      notes.push('Armhole is estimated from chest proportion.');
    }
    if (ai?.notes) notes.push(ai.notes);
    if (warnings.length) notes.unshift(`Automatic check flagged: ${warnings.join('; ')}.`);

    return NextResponse.json({
      unit: 'cm',
      measurements: calibrated,
      raw_measurements: raw,
      confidence,
      notes: notes.join(' '),
      warnings: warnings.length ? warnings : undefined,
      source: geometric ? 'geometry' : 'ai',
    });
  } catch (err) {
    console.error('measure route error', err);
    return NextResponse.json({ error: 'Failed to estimate measurements. Please try again.' }, { status: 500 });
  }
}

const GEOMETRIC_KEYS = [
  'shoulder_width', 'chest', 'waist', 'hip', 'sleeve_length', 'inseam', 'neck',
  'arm_hole', 'thigh', 'rise', 'trouser_length',
];

function sanitizeGeometric(input: unknown): Record<string, number> | null {
  if (!input || typeof input !== 'object') return null;
  const out: Record<string, number> = {};
  for (const key of GEOMETRIC_KEYS) {
    const v = (input as Record<string, unknown>)[key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 300) return null;
    out[key] = v;
  }
  return out;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

interface AiEstimate {
  measurements: Record<string, number>;
  confidence: 'low' | 'medium' | 'high';
  notes?: string;
}

/** Three parallel low-temperature calls, median per measurement — Gemini output is noisy run to run. */
async function estimateWithGemini(
  apiKey: string,
  heightCm: number,
  front: PoseInput,
  side: PoseInput
): Promise<AiEstimate | null> {
  const guideBuffer = await readFile(path.join(process.cwd(), 'public', 'measurement-guide.png'));
  const ai = new GoogleGenAI({ apiKey });
  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3-flash-preview';
  const frontImage = dataUrlToInlineData(front.image);
  const sideImage = dataUrlToInlineData(side.image);

  const prompt = buildPrompt(heightCm, front, side);
  const contents = [
    {
      role: 'user' as const,
      parts: [
        { text: prompt },
        { inlineData: { mimeType: 'image/png', data: guideBuffer.toString('base64') } },
        { inlineData: frontImage },
        { inlineData: sideImage },
      ],
    },
  ];
  const config = { responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA, temperature: 0.3 };

  const one = async (): Promise<AiEstimate> => {
    let response;
    try {
      response = await ai.models.generateContent({ model: primaryModel, contents, config });
    } catch (primaryErr) {
      console.warn(`Gemini primary model "${primaryModel}" failed, falling back to "${fallbackModel}"`, primaryErr);
      response = await ai.models.generateContent({ model: fallbackModel, contents, config });
    }
    if (!response.text) throw new Error('empty response');
    return JSON.parse(response.text) as AiEstimate;
  };

  const settled = await Promise.allSettled([one(), one(), one()]);
  const runs = settled.filter((r): r is PromiseFulfilledResult<AiEstimate> => r.status === 'fulfilled').map((r) => r.value);
  if (runs.length === 0) return null;

  const keys = Object.keys(runs[0].measurements ?? {});
  const measurements: Record<string, number> = {};
  for (const k of keys) {
    const vals = runs.map((r) => r.measurements?.[k]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (vals.length) measurements[k] = Math.round(median(vals) * 10) / 10;
  }
  const order = ['low', 'medium', 'high'] as const;
  const worst = runs.reduce((a, r) => (order.indexOf(r.confidence) < order.indexOf(a) ? r.confidence : a), 'high' as AiEstimate['confidence']);
  return { measurements, confidence: worst, notes: runs.find((r) => r.notes)?.notes };
}

function buildPrompt(heightCm: number, front: PoseInput, side: PoseInput): string {
  return `You are an expert tailor's assistant estimating body measurements for garment fitting.

You are given:
1. A reference diagram (image 1) showing the standard body measurement points and how each is defined.
2. A front-facing photo of a person (image 2), plus MediaPipe pose landmarks detected on it (normalized 0-1 coordinates, origin top-left). Each landmark includes a "visibility" score (0-1) — MediaPipe's own confidence that the point was actually visible rather than occluded or guessed: ${JSON.stringify(front.landmarks)}
3. A side-facing photo of the same person (image 3), plus its MediaPipe pose landmarks with the same visibility scores: ${JSON.stringify(side.landmarks)}
4. The person's actual height: ${heightCm} cm — use this as your real-world scale reference.

Using the height as scale and the landmark coordinates plus what you observe visually in both photos, estimate these measurements in centimeters: shoulder width, chest/bust, waist, hip, sleeve length, inseam, and neck circumference.

Girth measurements (chest, waist, hip, neck) must be inferred from the combination of front width and side depth (treat the torso cross-section as roughly elliptical) — do not just double the front-view width.

Any landmark with visibility below 0.5 was likely occluded or estimated by MediaPipe rather than clearly seen — rely more on your own visual reading of the photo for measurements that depend on that point, and lower your confidence accordingly.

Respond ONLY with JSON matching the provided schema. Set "confidence" based on image quality, pose clarity, landmark visibility scores, and whether clothing was baggy. Use "notes" for anything that reduced your confidence (e.g. "arms partially occluded shoulder points").`;
}
