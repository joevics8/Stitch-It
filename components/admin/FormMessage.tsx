'use client';

import { useEffect, useRef } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

/**
 * Error/success banner that scrolls itself into view. Admin forms are long and the
 * submit button sits at the bottom, so a message at the top would otherwise go unseen.
 */
export function FormMessage({ error, success }: { error?: string | null; success?: string | null }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error || success) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error, success]);

  if (!error && !success) return null;
  return (
    <div
      ref={ref}
      role={error ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-sm border p-3 text-sm ${
        error
          ? 'border-[hsl(var(--rust))] bg-[hsl(var(--rust))]/5 text-[hsl(var(--rust))]'
          : 'border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/5 text-[hsl(var(--verified))]'
      }`}
    >
      {error ? <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" /> : <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />}
      <span>{error ?? success}</span>
    </div>
  );
}
