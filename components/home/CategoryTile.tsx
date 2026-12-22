'use client';

import { useState } from 'react';
import Link from 'next/link';

interface Props {
  label: string;
  href: string;
  /** Tailwind gradient classes shown when there is no photo, or it fails to load. */
  fallback: string;
  image?: string;
  tall: boolean;
  /** Extra classes (used to order the tiles in a single row on wide screens). */
  className?: string;
}

export function CategoryTile({ label, href, fallback, image, tall, className = '' }: Props) {
  // A catalogue image can 404 or be blocked; fall back to the gradient instead of a broken-image icon.
  const [failed, setFailed] = useState(false);

  return (
    <Link
      href={href}
      className={`group relative block overflow-hidden rounded-xl bg-gradient-to-br ${fallback} ${
        tall ? 'aspect-[3/5]' : 'aspect-[3/4.2]'
      } md:aspect-[3/4] ${className}`}
    >
      {image && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
      <div className="absolute bottom-3 left-3 right-3">
        <span className="block font-serif text-lg md:text-xl font-semibold leading-tight text-white">{label}</span>
        <span className="mt-1 block h-px w-8 bg-[#D4AF6A] transition-all duration-300 group-hover:w-14" />
      </div>
    </Link>
  );
}
