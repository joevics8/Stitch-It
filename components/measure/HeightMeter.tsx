'use client';

import { useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Camera, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { detectBody, prepareImage } from '@/lib/pose';
import { estimateHeight, REFERENCES, type AiPoints, type Point, type ReferenceId } from '@/lib/height-reference';

const MARKERS = [
  { key: 'refA', label: 'Object end 1', color: '#e11d48' },
  { key: 'refB', label: 'Object end 2', color: '#e11d48' },
  { key: 'head', label: 'Top of head', color: '#0f766e' },
  { key: 'feet', label: 'Heels on floor', color: '#1d4ed8' },
] as const;
type Key = (typeof MARKERS)[number]['key'];
type Points = Partial<Record<Key, Point>>; // fractions of the photo, 0-1

export function HeightMeter({ onUse, onClose }: { onUse: (cm: number) => void; onClose: () => void }) {
  const [ref, setRef] = useState<ReferenceId>('a4');
  const [photo, setPhoto] = useState<{ url: string; w: number; h: number } | null>(null);
  const [points, setPoints] = useState<Points>({});
  const [active, setActive] = useState<Key>('refA');
  const [ai, setAi] = useState<{ loading: boolean; points?: AiPoints; message?: string }>({ loading: false });
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0); // ignores results that arrive after a newer photo

  const load = async (file: File) => {
    const id = ++run.current;
    const url = URL.createObjectURL(file);
    setError(null);
    setPoints({});
    setActive('refA');
    setAi({ loading: true });
    const img = new Image();
    img.onerror = () => setError("Couldn't open that photo. Try another.");
    img.onload = () => id === run.current && setPhoto({ url, w: img.naturalWidth, h: img.naturalHeight });
    img.src = url;

    try {
      const prepared = await prepareImage(url);
      // Two independent readings at once: the body outline here, and Gemini on the server.
      detectBody(prepared.canvas)
        .then(({ silhouette }) => {
          if (!silhouette || id !== run.current) return;
          const { width, height, data } = silhouette;
          let top = -1, bottom = -1, topX = 0, bottomX = 0;
          for (let y = 0; y < height; y++) {
            const x = data.subarray(y * width, (y + 1) * width).findIndex((v) => v > 0);
            if (x < 0) continue;
            if (top < 0) { top = y; topX = x; }
            bottom = y; bottomX = x;
          }
          if (top < 0) return;
          // Suggestions only: never replace a point the user has already placed.
          setPoints((p) => ({
            head: { x: topX / width, y: top / height },
            feet: { x: bottomX / width, y: (bottom + 1) / height },
            ...p,
          }));
        })
        .catch(() => {});

      const res = await fetch('/api/measure/height', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: prepared.dataUrl, reference: ref }),
      });
      const body = await res.json().catch(() => null);
      if (id !== run.current) return;
      setAi({ loading: false, points: body?.points ?? undefined, message: body?.issue ?? body?.error ?? (res.ok ? undefined : 'AI check failed.') });
    } catch {
      if (id === run.current) setAi({ loading: false, message: 'AI check failed. Your own markers still work.' });
    }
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
      ? estimateHeight({ refA: toPixels(p.refA), refB: toPixels(p.refB), head: toPixels(p.head), feet: toPixels(p.feet) }, ref)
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
        <li>Hold the object flat beside your shoulder, in line with your ear, facing the camera, turned diagonally</li>
      </ul>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(REFERENCES) as ReferenceId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={ref === id}
            onClick={() => { setRef(id); setPhoto(null); setPoints({}); run.current++; }}
            className={`rounded-full border px-3 py-1.5 text-xs ${ref === id ? 'bg-[hsl(var(--ink))] text-[hsl(var(--paper))]' : 'border-border'}`}
          >
            {REFERENCES[id].label}
          </button>
        ))}
      </div>

      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-full border border-border py-3 text-sm font-medium">
        <Camera className="h-4 w-4" />
        {photo ? 'Use a different photo' : 'Take or choose a photo'}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) load(file);
          }}
        />
      </label>

      {error && <p role="alert" className="text-sm text-[hsl(var(--rust))]">{error}</p>}

      {photo && (
        <>
          <p className="text-xs">Pick a marker, then tap the photo. For the object, mark {REFERENCES[ref].mark}.</p>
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
