import Link from 'next/link';
import { ShoppingBag } from 'lucide-react';

export function Header() {
  return (
    <header className="sticky top-0 z-30 bg-[hsl(var(--paper))]/95 backdrop-blur border-b border-border">
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center justify-between h-16">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-serif text-2xl font-semibold tracking-tight text-[hsl(var(--ink))]">
              Stitch-It
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <Link href="/styles" className="hover:text-[hsl(var(--verified))] transition-colors">
              Styles
            </Link>
            <Link href="/measurements" className="hover:text-[hsl(var(--verified))] transition-colors">
              My Measurements
            </Link>
            <Link href="/shop" className="hover:text-[hsl(var(--verified))] transition-colors">
              Shop
            </Link>
            <Link href="/request-style" className="hover:text-[hsl(var(--verified))] transition-colors">
              Upload Your Style
            </Link>
            <Link href="/profile" className="hover:text-[hsl(var(--verified))] transition-colors">
              Profile
            </Link>
          </nav>

          <Link
            href="/cart"
            aria-label="Your bag"
            className="flex items-center justify-center h-9 w-9 rounded-full border border-border hover:border-[hsl(var(--verified))] hover:text-[hsl(var(--verified))] transition-colors"
          >
            <ShoppingBag className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
