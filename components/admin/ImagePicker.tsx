'use client';

import { useEffect, useState } from 'react';
import { Star, X } from 'lucide-react';
import { Label } from '@/components/ui/label';
import type { ImageItem } from '@/lib/admin-form';

const MAX_IMAGES = 8;

/** Stable preview for a picked file: read once into a data URL (blob URLs created per render can break on Android). */
function FileThumb({ file }: { file: File }) {
  const [src, setSrc] = useState<string | null>(null);
  const [bad, setBad] = useState(false);

  useEffect(() => {
    let alive = true;
    const reader = new FileReader();
    reader.onload = () => {
      if (!alive || typeof reader.result !== 'string') return;
      const probe = new Image();
      probe.onload = () => alive && setSrc(reader.result as string);
      probe.onerror = () => alive && setBad(true);
      probe.src = reader.result;
    };
    reader.onerror = () => alive && setBad(true);
    reader.readAsDataURL(file);
    return () => {
      alive = false;
    };
  }, [file]);

  if (bad) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[hsl(var(--rust))]/10 p-1 text-center text-[10px] leading-tight text-[hsl(var(--rust))]">
        Unsupported image
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <div className="h-full w-full animate-pulse bg-muted" />;
}

export function ImagePicker({ items, onChange }: { items: ImageItem[]; onChange: (items: ImageItem[]) => void }) {
  const [notice, setNotice] = useState<string | null>(null);

  const add = (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    const images = picked.filter((f) => f.type.startsWith('image/'));
    const room = MAX_IMAGES - items.length;
    setNotice(
      images.length < picked.length
        ? 'Some files weren’t images and were skipped.'
        : images.length > room
        ? `You can add up to ${MAX_IMAGES} images.`
        : null
    );
    const stamp = Date.now();
    onChange([...items, ...images.slice(0, Math.max(room, 0)).map((file, i) => ({ id: `f${stamp}-${i}`, file }))]);
  };

  const makeCover = (id: string) => {
    const picked = items.find((i) => i.id === id);
    if (picked) onChange([picked, ...items.filter((i) => i.id !== id)]);
  };

  return (
    <div>
      <Label className="text-sm font-semibold">
        Images <span className="font-normal text-muted-foreground">({items.length}/{MAX_IMAGES}) — the first is the cover</span>
      </Label>
      <div className="mt-2 flex flex-wrap gap-3">
        {items.map((item, idx) => (
          <div key={item.id} className="relative h-24 w-[72px] overflow-hidden rounded-lg bg-muted">
            {item.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.url} alt="" className="h-full w-full object-cover" />
            ) : (
              <FileThumb file={item.file!} />
            )}
            <button
              type="button"
              aria-label="Remove image"
              onClick={() => onChange(items.filter((i) => i.id !== item.id))}
              className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white"
            >
              <X className="h-3 w-3" />
            </button>
            {idx === 0 ? (
              <span className="absolute inset-x-0 bottom-0 bg-[#B8893A] py-0.5 text-center text-[10px] font-semibold text-white">Cover</span>
            ) : (
              <button
                type="button"
                onClick={() => makeCover(item.id)}
                className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-0.5 bg-black/55 py-0.5 text-[10px] text-white"
              >
                <Star className="h-2.5 w-2.5" /> Cover
              </button>
            )}
          </div>
        ))}
        {items.length < MAX_IMAGES && (
          <label className="flex h-24 w-[72px] cursor-pointer items-center justify-center rounded-2xl bg-white shadow-sm border border-dashed border-border text-xs text-muted-foreground hover:border-[hsl(var(--verified))]">
            + Add
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                add(e.target.files);
                e.target.value = ''; // allow picking the same photo again
              }}
            />
          </label>
        )}
      </div>
      {notice && <p className="mt-2 text-xs text-[hsl(var(--rust))]">{notice}</p>}
    </div>
  );
}
