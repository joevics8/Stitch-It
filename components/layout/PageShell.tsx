'use client';

import { usePathname } from 'next/navigation';

/**
 * The homepage and the admin keep their own backgrounds; every other page sits on the warm
 * sand "canvas" so it doesn't read as a flat white sheet.
 */
export function PageShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const plain = pathname === '/' || pathname.startsWith('/admin');
  // The Styles and Shop listings keep their original look, including the old border and grey tones.
  const classic = pathname === '/styles' || pathname === '/shop';
  const look = classic ? 'flex-1 classic-page' : plain ? 'flex-1' : 'flex-1 page-canvas';
  return <main className={look}>{children}</main>;
}
