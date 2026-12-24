import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { StyleCard } from '@/components/styles/StyleCard';
import type { Style } from '@/lib/styles';

export const dynamic = 'force-dynamic';

export default async function FavoritesPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/favorites');
  const { data, error } = await supabase.from('favorites').select('styles(*)').order('created_at', { ascending: false });
  const styles = ((data ?? []) as unknown as { styles: Style | null }[]).flatMap((r) => (r.styles?.is_active ? [r.styles] : []));

  return (
    <div className="mx-auto max-w-lg px-4 py-8 pb-32 md:max-w-4xl">
      <h1 className="mb-5 font-serif text-2xl font-semibold">Favourites</h1>
      {error ? (
        <p className="text-sm">Could not load your favourites. Please refresh.</p>
      ) : styles.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Tap the heart on a style to save it here. <Link href="/styles" className="underline">Browse styles</Link>
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {styles.map((s) => <StyleCard key={s.id} style={s} />)}
        </div>
      )}
    </div>
  );
}
