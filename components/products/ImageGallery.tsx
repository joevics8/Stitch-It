'use client';

import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Share2 } from 'lucide-react';

interface Props {
  images: string[];
  alt: string;
  /** Tailwind aspect class, e.g. aspect-square or aspect-[3/4]. */
  aspect?: string;
  /** Percentage discount badge, shown top-left when set. */
  discountPct?: number;
  /** Show the share button (product pages). */
  shareable?: boolean;
}

/** Swipeable gallery: native scroll-snap, so it feels right on phones; arrows appear on larger screens. */
export function ImageGallery({ images, alt, aspect = 'aspect-square', discountPct, shareable = false }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [shareNote, setShareNote] = useState<string | null>(null);

  const go = (to: number) => {
    const el = scroller.current;
    if (!el) return;
    const next = Math.max(0, Math.min(images.length - 1, to));
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: alt, url });
      } else {
        await navigator.clipboard.writeText(url);
        setShareNote('Link copied');
        setTimeout(() => setShareNote(null), 2000);
      }
    } catch {
      /* user cancelled sharing */
    }
  };

  if (images.length === 0) {
    return (
      <div className={`${aspect} flex items-center justify-center bg-muted text-sm text-muted-foreground`}>
        No image yet
      </div>
    );
  }

  return (
    <div className={`relative ${aspect} bg-muted`}>
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="flex h-full w-full snap-x snap-mandatory overflow-x-auto hide-scrollbar"
      >
        {images.map((src, i) => (
          <div key={src + i} className="h-full w-full shrink-0 snap-center">
            {failed.has(i) ? (
              <div className="flex h-full w-full items-center justify-center text-sm text-muted-foreground">
                Image unavailable
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={src}
                alt={`${alt} — photo ${i + 1} of ${images.length}`}
                loading={i === 0 ? 'eager' : 'lazy'}
                onError={() => setFailed((prev) => new Set(prev).add(i))}
                className="h-full w-full object-cover"
              />
            )}
          </div>
        ))}
      </div>

      {discountPct ? (
        <span className="absolute left-3 top-3 rounded-full bg-[hsl(var(--rust))] px-2 py-0.5 text-xs font-semibold text-white">
          -{discountPct}%
        </span>
      ) : null}

      {shareable && (
        <button
          type="button"
          onClick={share}
          aria-label="Share"
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[hsl(var(--ink))] shadow"
        >
          <Share2 className="h-4 w-4" />
        </button>
      )}
      {shareNote && (
        <span className="absolute right-3 top-14 rounded-full bg-black/75 px-2 py-1 text-xs text-white">{shareNote}</span>
      )}

      {images.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous image"
            onClick={() => go(index - 1)}
            className="absolute left-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 shadow md:flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Next image"
            onClick={() => go(index + 1)}
            className="absolute right-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 shadow md:flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
            {images.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Go to image ${i + 1}`}
                onClick={() => go(i)}
                className={`h-1.5 rounded-full transition-all ${i === index ? 'w-4 bg-white' : 'w-1.5 bg-white/60'}`}
              />
            ))}
          </div>
          <span className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white">
            {index + 1}/{images.length}
          </span>
        </>
      )}
    </div>
  );
}
