'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="max-w-md mx-auto px-4 py-24 text-center">
      <h1 className="font-serif text-2xl font-semibold mb-2">Something went wrong</h1>
      <p className="text-sm text-muted-foreground mb-6">
        We hit an unexpected problem. Please try again, or head back home.
      </p>
      <div className="flex gap-3 justify-center">
        <button
          onClick={reset}
          className="rounded-full bg-[hsl(var(--ink))] text-[hsl(var(--paper))] font-semibold px-5 py-2.5 hover:opacity-90"
        >
          Try again
        </button>
        <Link href="/" className="rounded-full border border-border font-semibold px-5 py-2.5 hover:border-[hsl(var(--verified))]">
          Home
        </Link>
      </div>
    </div>
  );
}
