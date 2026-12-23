import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { StyleCard } from '@/components/styles/StyleCard';
import { BULK_CATEGORIES, CATEGORY_TABS, type Style } from '@/lib/styles';
import type { SortOption } from '@/lib/products';

export const metadata: Metadata = { title: 'Styles' };
export const dynamic = 'force-dynamic';

const GENDER_CHIPS: { value: string; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'kid', label: 'Kids' },
];

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

interface SearchParams {
  measurementId?: string;
  gender?: string;
  kid?: string;
  category?: string;
  q?: string;
  sort?: SortOption;
}

export default async function StylesPage({ searchParams }: { searchParams: SearchParams }) {
  const gender = searchParams.gender || 'all';
  const kid = gender === 'kid' && (searchParams.kid === 'male' || searchParams.kid === 'female') ? searchParams.kid : '';
  const category = searchParams.category || 'featured';
  const q = searchParams.q?.trim() ?? '';
  const sort: SortOption = searchParams.sort || 'newest';
  const measurementId = searchParams.measurementId;

  const supabase = createClient();
  let query = supabase.from('styles').select('*').eq('is_active', true);

  if (gender !== 'all') query = query.eq('gender', gender);
  // Untagged kids styles show under both boys and girls until they're tagged.
  if (kid) query = query.or(`kid_gender.eq.${kid},kid_gender.is.null`);
  if (category === 'new') query = query.eq('is_new', true);
  else if (category !== 'featured') query = query.eq('category', category);
  if (q) query = query.ilike('name', `%${q}%`);

  if (sort === 'price_asc') query = query.order('price', { ascending: true });
  else if (sort === 'price_desc') query = query.order('price', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  const { data } = await query;
  const styles = (data ?? []) as Style[];

  let measurementName: string | null = null;
  if (measurementId) {
    const { data: profile } = await supabase
      .from('measurement_profiles')
      .select('name')
      .eq('id', measurementId)
      .single();
    measurementName = profile?.name ?? null;
  }

  const withParams = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    if (measurementId) params.set('measurementId', measurementId);
    const merged = { gender, kid, category, q, sort, ...overrides };
    if (merged.gender && merged.gender !== 'all') params.set('gender', merged.gender);
    if (merged.gender === 'kid' && merged.kid) params.set('kid', merged.kid);
    if (merged.category && merged.category !== 'featured') params.set('category', merged.category);
    if (merged.q) params.set('q', merged.q);
    if (merged.sort && merged.sort !== 'newest') params.set('sort', merged.sort);
    const qs = params.toString();
    return qs ? `/styles?${qs}` : '/styles';
  };

  const cardHref = (styleId: string) =>
    measurementId ? `/customize/${styleId}?measurementId=${measurementId}` : `/styles/${styleId}`;

  return (
    <div>
      <div className="bg-[hsl(var(--muted))] border-b border-border py-6 text-center px-4">
        <h1 className="font-serif text-2xl md:text-3xl font-semibold">
          {measurementId ? 'Choose a Style' : 'Styles'}
        </h1>
        {measurementName && (
          <p className="text-sm text-muted-foreground mt-1">
            Using measurements: <span className="font-medium text-foreground">{measurementName}</span>
          </p>
        )}
      </div>

      {/* Horizontal gender filter */}
      <div className="border-b border-border overflow-x-auto">
        <div className="flex gap-2 px-4 py-3 max-w-6xl mx-auto">
          {GENDER_CHIPS.map((chip) => (
            <Link
              key={chip.value}
              href={withParams({ gender: chip.value })}
              className={`shrink-0 text-sm font-medium px-4 py-2 rounded-full border transition-colors ${
                gender === chip.value
                  ? 'border-[hsl(var(--verified))] bg-[hsl(var(--verified))] text-white'
                  : 'border-border text-muted-foreground hover:border-[hsl(var(--verified))]'
              }`}
            >
              {chip.label}
            </Link>
          ))}
        </div>
      </div>

      {gender === 'kid' && (
        <div className="border-b border-border overflow-x-auto">
          <div className="flex gap-2 px-4 py-2 max-w-6xl mx-auto">
            {[
              { value: '', label: 'All kids' },
              { value: 'male', label: 'Boys' },
              { value: 'female', label: 'Girls' },
            ].map((c) => (
              <Link
                key={c.value || 'all'}
                href={withParams({ gender: 'kid', kid: c.value })}
                className={`shrink-0 text-xs font-medium px-3 py-1.5 rounded-full border transition-colors ${
                  kid === c.value
                    ? 'border-[hsl(var(--ink))] bg-[hsl(var(--ink))] text-[hsl(var(--paper))]'
                    : 'border-border text-muted-foreground hover:border-[hsl(var(--ink))]'
                }`}
              >
                {c.label}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Category tabs */}
      <div className="border-b border-border overflow-x-auto">
        <div className="flex gap-2 px-4 py-3 whitespace-nowrap max-w-6xl mx-auto">
          {CATEGORY_TABS.map((tab) => (
            <Link
              key={tab.value}
              href={withParams({ category: tab.value })}
              className={`text-sm font-medium px-4 py-1.5 rounded-full border transition-colors ${
                category === tab.value
                  ? 'border-[hsl(var(--ink))] bg-[hsl(var(--ink))] text-[hsl(var(--paper))] shadow-sm'
                  : 'border-border bg-white text-muted-foreground hover:border-[#B8893A] hover:text-[#B8893A]'
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </div>
      </div>

      {/* Search + sort */}
      <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap gap-3 border-b border-border">
        <form action="/styles" method="get" className="flex flex-1 flex-wrap gap-3">
          {measurementId && <input type="hidden" name="measurementId" value={measurementId} />}
          {gender !== 'all' && <input type="hidden" name="gender" value={gender} />}
          {category !== 'featured' && <input type="hidden" name="category" value={category} />}
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search styles…"
            className="flex-1 min-w-[160px] text-sm rounded-xl border border-border bg-white px-3 py-2"
          />
          <select
            name="sort"
            defaultValue={sort}
            className="text-sm rounded-xl border border-border bg-white px-3 py-2"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>Sort: {o.label}</option>
            ))}
          </select>
          <button type="submit" className="text-sm font-semibold text-[hsl(var(--verified))] px-2">
            Go
          </button>
        </form>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 pb-16">
        {BULK_CATEGORIES[category as Style['category']] && (
          <Link
            href={`/request-style?service=${BULK_CATEGORIES[category as Style['category']]!.service}`}
            className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--verified))]/30 bg-[hsl(var(--verified))]/5 px-4 py-3 text-sm"
          >
            <span>{BULK_CATEGORIES[category as Style['category']]!.text} Get a quote for the whole group.</span>
            <span className="shrink-0 font-semibold text-[hsl(var(--verified))]">Get a quote &rarr;</span>
          </Link>
        )}
        {styles.length === 0 ? (
          <div className="rounded-2xl bg-white shadow-sm border border-dashed border-border p-10 text-center">
            <p className="text-sm text-muted-foreground mb-4">
              No styles match yet — try a different filter, or tell us exactly what you want.
            </p>
            <Link href="/request-style" className="text-sm font-semibold text-[hsl(var(--verified))]">
              Request a Style &rarr;
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-6">
            {styles.map((style) => (
              <StyleCard key={style.id} style={style} href={cardHref(style.id)} />
            ))}
          </div>
        )}

        <div className="mt-10 rounded-2xl bg-white shadow-sm border border-border overflow-hidden flex flex-col sm:flex-row">
          <div className="flex-1 p-5">
            <p className="font-semibold mb-1">Request a Style</p>
            <p className="text-sm text-muted-foreground">
              Have a specific style you want to sew? Upload it and we&rsquo;ll get you a quote.
            </p>
          </div>
          <Link
            href="/request-style"
            className="flex items-center justify-center bg-[hsl(var(--verified))]/10 text-[hsl(var(--verified))] font-semibold px-6 py-4 shrink-0 hover:bg-[hsl(var(--verified))]/15 transition-colors"
          >
            Upload Your Style
          </Link>
        </div>
      </div>
    </div>
  );
}
