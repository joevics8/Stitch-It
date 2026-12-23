import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="max-w-md mx-auto px-4 py-24 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-[hsl(var(--verified))] mb-2">404</p>
      <h1 className="font-serif text-2xl font-semibold mb-2">Page not found</h1>
      <p className="text-sm text-muted-foreground mb-6">That page doesn&rsquo;t exist or has moved.</p>
      <Link
        href="/styles"
        className="inline-block rounded-full bg-[hsl(var(--ink))] text-[hsl(var(--paper))] font-semibold px-5 py-2.5 hover:opacity-90"
      >
        Browse styles
      </Link>
    </div>
  );
}
