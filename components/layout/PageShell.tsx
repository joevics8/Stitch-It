'use client';

import { usePathname } from 'next/navigation';

/**
 * The homepage and the admin keep their own backgrounds; every other page sits on the warm
 * sand "canvas" so it doesn't read as a flat white sheet.
 */
export function PageShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const plain = pathname === '/' || pathname.startsWith('/admin');
  return <main className={plain ? 'flex-1' : 'flex-1 page-canvas'}>{children}</main>;
}
