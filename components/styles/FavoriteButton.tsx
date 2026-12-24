'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Heart } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

// One lookup shared by all the cards on a page; refreshed after a few seconds.
let cache: { at: number; ids: Promise<Set<string>> } | null = null;
function savedIds() {
  if (!cache || Date.now() - cache.at > 5000) {
    cache = {
      at: Date.now(),
      ids: Promise.resolve(createClient().from('favorites').select('style_id')).then(
        ({ data }) => new Set((data ?? []).map((r) => r.style_id as string))
      ),
    };
  }
  return cache.ids;
}

export function FavoriteButton({ styleId, className }: { styleId: string; className: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    savedIds().then((ids) => setSaved(ids.has(styleId)));
  }, [styleId]);

  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault(); // the card around it is a link
    e.stopPropagation();
    setBusy(true);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
    const next = !saved;
    setSaved(next);
    const { error } = next
      ? await supabase.from('favorites').upsert({ user_id: user.id, style_id: styleId })
      : await supabase.from('favorites').delete().eq('style_id', styleId).eq('user_id', user.id);
    if (error) setSaved(!next);
    cache = null;
    setBusy(false);
    if (pathname === '/favorites') router.refresh();
  };

  return (
    <button type="button" aria-label={saved ? 'Remove from favourites' : 'Save to favourites'} aria-pressed={saved} disabled={busy} onClick={toggle} className={className}>
      <Heart className={`h-4 w-4 ${saved ? 'fill-rose-600 text-rose-600' : ''}`} />
    </button>
  );
}
