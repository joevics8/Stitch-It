import { Loader2 } from 'lucide-react';

/** Full-screen "we're working on it" cover, shown the moment a photo or video is picked. */
export function ProcessingOverlay({ title, hint, pct }: { title: string; hint?: string; pct?: number }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 px-6 backdrop-blur-sm"
    >
      <div className="w-full max-w-xs rounded-2xl bg-white p-6 text-center shadow-xl">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-[#B8893A]" />
        <p className="mt-4 text-sm font-semibold">{title}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        {typeof pct === 'number' && (
          <div className="mx-auto mt-4 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-[#D4AF6A] transition-all duration-300" style={{ width: `${Math.max(4, Math.min(100, pct))}%` }} />
          </div>
        )}
      </div>
    </div>
  );
}
