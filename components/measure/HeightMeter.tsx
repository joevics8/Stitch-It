'use client';

import { useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Camera, ImagePlus, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CameraCapture } from '@/components/measure/CameraCapture';
import { checkFullBodyFraming, detectBody, loadImage } from '@/lib/pose';
import { autoLighten } from '@/lib/lighting';
import { rectifyTilt, type Silhouette, type TiltMeta } from '@/lib/tilt';
import { estimateHeight, referenceSpan, REFERENCES, type AiPoints, type Hold, type Point, type ReferenceId } from '@/lib/height-reference';
import { HoldGuide } from '@/components/measure/HoldGuide';

const MARKERS = [
  { key: 'refA', label: 'Object end 1', color: '#e11d48' },
  { key: 'refB', label: 'Object end 2', color: '#e11d48' },
  { key: 'head', label: 'Top of head', color: '#0f766e' },
  { key: 'feet', label: 'Heels on floor', color: '#1d4ed8' },
] as const;
type Key = (typeof MARKERS)[number]['key'];
type Points = Partial<Record<Key, Point>>; // fractions of the photo, 0-1

const MAX_PHOTO_SIDE = 3200;

function scaled(source: HTMLImageElement | HTMLCanvasElement, maxSide: number): HTMLCanvasElement {
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const k = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Suggested head and heel markers from the body outline. */
function outlineEnds(silhouette: Silhouette | null): Points {
  if (!silhouette) return {};
  const { width, height, data } = silhouette;
  let head: Point | undefined;
  let feet: Point | undefined;
  for (let y = 0; y < height; y++) {
    const x = data.subarray(y * width, (y + 1) * width).indexOf(1);
    if (x < 0) continue;
    head ??= { x: x / width, y: y / height };
    feet = { x: x / width, y: (y + 1) / height };
  }
  return head ? { head, feet } : {};
}

export function HeightMeter({ onUse, onClose }: { onUse: (cm: number) => void; onClose: () => void }) {
  const [ref, setRef] = useState<ReferenceId>('a4');
  const [hold, setHold] = useState<Hold>('upright');
  const [photo, setPhoto] = useState<{ url: string; w: number; h: number } | null>(null);
  const [points, setPoints] = useState<Points>({});
  const [active, setActive] = useState<Key>('refA');
  const [ai, setAi] = useState<{ loading: boolean; points?: AiPoints; message?: string }>({ loading: false });
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [camera, setCamera] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const run = useRef(0); // ignores results that arrive after a newer photo

  const load = async (source: string, meta?: TiltMeta) => {
    const id = ++run.current;
    setError(null);
    setPhoto(null);
    setPoints({});
    setNotes([]);
    setActive('refA');
    setAi({ loading: false });
    setPreparing(true);
    try {
      // Same fixes as the body photos (brighten, level, framing check), but kept large:
      // the reference is small, so every pixel counts.
      const img = await loadImage(source);
      const full = scaled(img, MAX_PHOTO_SIDE);
      const found: string[] = [];
      if (autoLighten(full).applied) found.push('Photo was dark, so we brightened it.');

      const body = await detectBody(scaled(full, 1280)).catch(() => null);
      const fix = rectifyTilt(full, body?.landmarks ?? [], body?.silhouette ?? null, meta, 'front');
      if (fix.applied) found.push(`Phone was tilted ${fix.tiltDeg.toFixed(1)}°, so we straightened the photo.`);
      else if (fix.skipped === 'too_tilted') found.push('Phone was tilted too far to correct. Retake it upright.');
      else if (!meta) found.push('We can’t check tilt on this photo, so make sure the phone was upright.');
      if (fix.landmarks.length) {
        const framing = checkFullBodyFraming(fix.landmarks);
        if (!framing.ok) found.push(`${framing.problem} Retake for a reliable result.`);
      }
      if (id !== run.current) return;

      setNotes(found);
      setPhoto({ url: fix.canvas.toDataURL('image/jpeg', 0.92), w: fix.canvas.width, h: fix.canvas.height });
      setPoints(outlineEnds(fix.silhouette));
      setPreparing(false);

      // Gemini gets the corrected photo and reads it on its own.
      setAi({ loading: true });
      const res = await fetch('/api/measure/height', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: scaled(fix.canvas, 1600).toDataURL('image/jpeg', 0.85), reference: ref, hold }),
      });
      const reply = await res.json().catch(() => null);
      if (id !== run.current) return;
      setAi({ loading: false, points: reply?.points ?? undefined, message: reply?.issue ?? reply?.error ?? (res.ok ? undefined : 'AI check failed.') });
    } catch {
      if (id !== run.current) return;
      setPreparing((was) => {
        if (was) setError("Couldn't open that photo. Try another.");
        else setAi({ loading: false, message: 'AI check failed. Your own markers still work.' });
        return false;
      });
    }
  };

  const reset = () => {
    run.current++;
    setPhoto(null);
    setPoints({});
    setNotes([]);
    setPreparing(false);
  };

  const openCamera = () => {
    setError(null);
    // iOS only delivers motion data (needed for tilt) after a permission prompt tied to a tap.
    const DM = (typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : null) as unknown as {
      requestPermission?: () => Promise<string>;
    } | null;
    DM?.requestPermission?.().catch(() => {});
    if (typeof navigator.mediaDevices?.getUserMedia === 'function') setCamera(true);
    else setError('This browser has no in-page camera. Upload a photo instead.');
  };

  const place = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setPoints((p) => ({ ...p, [active]: { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height } }));
  };
  const nudge = (dx: number, dy: number) =>
    photo && setPoints((p) => {
      const at = p[active];
      return at ? { ...p, [active]: { x: at.x + dx / photo.w, y: at.y + dy / photo.h } } : p;
    });

  const toPixels = (p: Point) => ({ x: p.x * (photo?.w ?? 0), y: p.y * (photo?.h ?? 0) });
  const estimate = (p?: Points) =>
    photo && p?.refA && p.refB && p.head && p.feet
      ? estimateHeight({ refA: toPixels(p.refA), refB: toPixels(p.refB), head: toPixels(p.head), feet: toPixels(p.feet) }, ref, hold)
      : null;
  const mine = estimate(points);
  const theirs = estimate(ai.points);
  const complete = MARKERS.every((m) => points[m.key]);
  const differ = mine && theirs && Math.abs(mine.heightCm - theirs.heightCm) > mine.heightCm * 0.03;
  const at = points[active];

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-lg font-semibold">Measure my height</h2>
        <button type="button" onClick={onClose} className="text-sm underline">Type it instead</button>
      </div>

      <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
        <li>Someone else (or a timer) takes the photo from about 3 big steps away</li>
        <li>Phone upright and level at your waist, normal 1x lens, not zoomed out</li>
        <li>Stand straight, no shoes, whole body and floor visible</li>
        <li>Hold the object flat beside your shoulder, in line with your ear, facing the camera</li>
      </ul>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(REFERENCES) as ReferenceId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={ref === id}
            onClick={() => { setRef(id); reset(); }}
            className={`rounded-full border px-3 py-1.5 text-xs ${ref === id ? 'bg-[hsl(var(--ink))] text-[hsl(var(--paper))]' : 'border-border'}`}
          >
            {REFERENCES[id].label}
          </button>
        ))}
      </div>

      {ref !== 'cd' && (
        <div role="group" aria-label="How you will hold it" className="grid grid-cols-2 gap-2">
          {(['upright', 'diagonal'] as const).map((h) => (
            <button
              key={h}
              type="button"
              aria-pressed={hold === h}
              onClick={() => { setHold(h); reset(); }}
              className={`rounded-lg border p-2 text-xs ${hold === h ? 'border-[hsl(var(--ink))] font-semibold' : 'border-border'}`}
            >
              {h === 'upright' ? 'Upright (long side up)' : 'Diagonal (more accurate)'}
            </button>
          ))}
        </div>
      )}

      {!photo && <HoldGuide reference={ref} hold={hold} />}

      <div className="flex gap-2">
        <Button type="button" className="flex-1" onClick={openCamera}>
          <Camera className="mr-2 h-4 w-4" /> {photo ? 'Retake with camera' : 'Open camera'}
        </Button>
        <Button type="button" variant="outline" className="shrink-0 px-4" aria-label="Upload a photo" onClick={() => uploadRef.current?.click()}>
          <ImagePlus className="h-4 w-4" />
        </Button>
        <input
          ref={uploadRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => load(reader.result as string);
            reader.readAsDataURL(file);
          }}
        />
      </div>

      {camera && (
        <CameraCapture
          startSlot="front"
          single={{
            title: 'Height photo',
            speech: 'Stand straight with your whole body in view. Hold the object flat beside your shoulder. Hold still.',
            guide: <HoldGuide reference={ref} hold={hold} overlay />,
            hint: 'Phone upright at waist height, about 3 big steps away. Hold the object beside your shoulder.',
          }}
          onCapture={(_slot, dataUrl, meta) => {
            setCamera(false);
            load(dataUrl, meta);
          }}
          onClose={() => setCamera(false)}
          onUnavailable={() => {
            setCamera(false);
            setError('Could not open the camera. Allow camera access, or upload a photo.');
          }}
        />
      )}

      {preparing && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Fixing light and tilt…
        </p>
      )}
      {notes.length > 0 && <p className="text-xs text-muted-foreground">{notes.join(' ')}</p>}
      {error && <p role="alert" className="text-sm text-[hsl(var(--rust))]">{error}</p>}

      {photo && (
        <>
          <p className="text-xs">Pick a marker, then tap the photo. For the object, mark {referenceSpan(ref, hold).mark}.</p>
          <div className="grid grid-cols-2 gap-2">
            {MARKERS.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={active === m.key}
                onClick={() => setActive(m.key)}
                className={`rounded-lg border p-2 text-xs ${active === m.key ? 'border-[hsl(var(--ink))] font-semibold' : 'border-border'}`}
              >
                <span style={{ color: m.color }}>●</span> {m.label} {points[m.key] ? '✓' : ''}
              </button>
            ))}
          </div>

          <div data-testid="photo" onClick={place} className="relative cursor-crosshair select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="Your height photo" className="block w-full" />
            {MARKERS.map((m) => {
              const p = points[m.key];
              return p ? (
                <span
                  key={m.key}
                  className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2"
                  style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, borderColor: m.color, boxShadow: '0 0 0 1px #fff' }}
                />
              ) : null;
            })}
          </div>

          {at && (
            <div className="sticky bottom-20 flex items-center gap-3 rounded-xl border border-border bg-card p-2">
              <div
                aria-hidden
                className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-border"
                style={{
                  backgroundImage: `url(${photo.url})`,
                  backgroundSize: '1400px auto',
                  backgroundPosition: `${48 - at.x * 1400}px ${48 - at.y * 1400 * (photo.h / photo.w)}px`,
                  backgroundRepeat: 'no-repeat',
                }}
              >
                <span className="absolute left-1/2 top-0 h-full w-px bg-rose-600" />
                <span className="absolute left-0 top-1/2 h-px w-full bg-rose-600" />
              </div>
              <div className="flex flex-wrap gap-2">
                {([[ArrowLeft, -2, 0, 'left'], [ArrowUp, 0, -2, 'up'], [ArrowDown, 0, 2, 'down'], [ArrowRight, 2, 0, 'right']] as const).map(
                  ([Icon, dx, dy, name]) => (
                    <button key={name} type="button" aria-label={`Move ${name}`} onClick={() => nudge(dx, dy)} className="rounded-lg border border-border p-2">
                      <Icon className="h-4 w-4" />
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          <div role="status" className="space-y-2 text-sm">
            {mine ? (
              <p>Your markers: <strong data-testid="mine">{mine.heightCm} cm</strong> (about ±{mine.errorCm} cm)</p>
            ) : (
              <p className="text-muted-foreground">
                {complete ? 'Those markers don’t give a believable height. Check each one.' : 'Place all four markers.'}
              </p>
            )}
            {ai.loading ? (
              <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> AI is checking the photo…</p>
            ) : theirs ? (
              <p>AI reading: <strong>{theirs.heightCm} cm</strong></p>
            ) : (
              <p className="text-muted-foreground">No AI reading. {ai.message}</p>
            )}
            {mine && mine.errorCm > 3 && (
              <p className="text-[hsl(var(--rust))]">The object looks small in this photo. A4 paper gives a much better result.</p>
            )}
            {differ && (
              <p className="text-[hsl(var(--rust))]">The two readings disagree. Check your markers or retake the photo.</p>
            )}
          </div>

          {mine && (
            <Button className="w-full" onClick={() => onUse(mine.heightCm)}>Use {mine.heightCm} cm</Button>
          )}
          {differ && theirs && (
            <Button variant="outline" className="w-full" onClick={() => onUse(theirs.heightCm)}>Use AI reading, {theirs.heightCm} cm</Button>
          )}
        </>
      )}
    </div>
  );
}
