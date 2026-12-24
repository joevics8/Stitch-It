import Link from 'next/link';
import { Metadata } from 'next';
import { Camera, ImagePlus, Ruler, Scissors, Sparkles } from 'lucide-react';
import {
  BabyIcon, BriefcaseIcon, ChampagneIcon, ChurchIcon, CrownIcon, GraduationCapIcon, ShirtFoldedIcon, SneakerIcon,
  SparkleIcon, TShirtIcon,
} from '@phosphor-icons/react/dist/ssr';
import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import { GarmentIcons } from '@/components/home/GarmentIcons';
import { createClient } from '@/lib/supabase/server';
import { StyleCard } from '@/components/styles/StyleCard';
import { CategoryTile } from '@/components/home/CategoryTile';
import { CLOTHING_TYPES } from '@/lib/clothing-types';
import { formatNaira, type Style } from '@/lib/styles';

export const metadata: Metadata = {
  title: 'Stitch-It — Get Measured, Get Styled',
  description: 'Get your measurements from two photos, browse styles, or request a custom design — all in one place.',
  alternates: { canonical: '/' },
};

const TYPE_ICONS: Record<string, PhosphorIcon> = {
  shirt: ShirtFoldedIcon,
  sparkles: SparkleIcon,
  gem: CrownIcon,
  briefcase: BriefcaseIcon,
  baby: BabyIcon,
  graduation: GraduationCapIcon,
  trophy: TShirtIcon,
  wine: ChampagneIcon,
  church: ChurchIcon,
  sun: SneakerIcon,
};

type CardKey = 'male' | 'female' | 'male_kids' | 'female_kids';

interface CategoryCard {
  key: CardKey;
  order: string;
  label: string;
  href: string;
  fallback: string;
}

// Left column: male then male kids. Right column (offset down): female then female kids.
const LEFT: CategoryCard[] = [
  { key: 'male', order: 'md:order-1', label: 'Browse Male Styles', href: '/styles?gender=male', fallback: 'from-[#8A3A2C] to-[#3D1712]' },
  { key: 'male_kids', order: 'md:order-3', label: 'Browse Male Kids Styles', href: '/styles?gender=kid&kid=male', fallback: 'from-[#2E4B5E] to-[#152530]' },
];
const RIGHT: CategoryCard[] = [
  { key: 'female', order: 'md:order-2', label: 'Browse Female Styles', href: '/styles?gender=female', fallback: 'from-[#7A3B5E] to-[#3E1F33]' },
  { key: 'female_kids', order: 'md:order-4', label: 'Browse Female Kids Styles', href: '/styles?gender=kid&kid=female', fallback: 'from-[#5E3A7A] to-[#2A1740]' },
];

const STEPS = [
  { icon: Ruler, title: 'Enter your height', desc: 'Type it, or measure it from a photo with a sheet of A4.' },
  { icon: Camera, title: 'Take two photos', desc: 'Front and side, in fitted clothing. A timer lets you shoot solo.' },
  { icon: Sparkles, title: 'Get measured', desc: 'Chest, waist, hip, sleeve, inseam and more — editable.' },
  { icon: Scissors, title: 'Pick a style', desc: 'Choose fabric and colour. We sew it to your numbers.' },
];

export const revalidate = 300;

/** Newest active styles, plus the newest cover image for each of the four category cards. */
interface HomeReview { id: string; product_id: string; rating: number; body: string; author_name: string }

/** Real reviews from verified buyers only, and the cheapest outfit on sale. */
async function getTrustData(): Promise<{ lowestPrice: number | null; reviews: HomeReview[] }> {
  try {
    const supabase = createClient();
    const [price, reviews] = await Promise.all([
      supabase.from('styles').select('price').eq('is_active', true).gt('price', 0).order('price').limit(1),
      supabase.from('product_reviews').select('id, product_id, rating, body, author_name')
        .eq('verified_purchase', true).gte('rating', 4).not('body', 'is', null)
        .order('created_at', { ascending: false }).limit(3),
    ]);
    return { lowestPrice: price.data?.[0]?.price ?? null, reviews: (reviews.data ?? []) as HomeReview[] };
  } catch {
    return { lowestPrice: null, reviews: [] };
  }
}

async function getHomeData(): Promise<{ latest: Style[]; covers: Partial<Record<CardKey, string>> }> {
  try {
    const supabase = createClient();
    const { data } = await supabase
      .from('styles')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(60);
    const styles = (data ?? []) as Style[];

    const covers: Partial<Record<CardKey, string>> = {};
    for (const s of styles) {
      const img = s.images?.[0];
      if (!img) continue;
      if (s.gender === 'male') covers.male ??= img;
      else if (s.gender === 'female') covers.female ??= img;
      else if (s.gender === 'kid') {
        // Untagged kids styles can stand in for either card until they're tagged.
        if (s.kid_gender === 'male' || !s.kid_gender) covers.male_kids ??= img;
        if (s.kid_gender === 'female' || !s.kid_gender) covers.female_kids ??= img;
      }
    }
    return { latest: styles.slice(0, 8), covers };
  } catch {
    return { latest: [], covers: {} };
  }
}

export default async function HomePage() {
  const [{ latest, covers }, { lowestPrice, reviews }] = await Promise.all([getHomeData(), getTrustData()]);

  return (
    <div>
      {/* Hero: white and airy — a woven trim, gold accents, editorial serif */}
      <section className="relative overflow-hidden bg-[hsl(var(--paper))]">
        {/* Aso-oke style trim along the top */}
        <div
          aria-hidden
          className="h-2 w-full"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='8' viewBox='0 0 16 8'%3E%3Crect width='16' height='8' fill='%230F1B33'/%3E%3Cpath d='M8 0l4 4-4 4-4-4z' fill='%23D4AF6A'/%3E%3C/svg%3E\")",
          }}
        />
        {/* Faint lattice behind the headline */}
        <div
          aria-hidden
          className="absolute inset-x-0 top-2 h-72 opacity-[0.06]"
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 48 48'%3E%3Cpath d='M24 4l20 20-20 20L4 24z' fill='none' stroke='%23B8893A' stroke-width='1'/%3E%3Ccircle cx='24' cy='24' r='2' fill='%23B8893A'/%3E%3C/svg%3E\")",
            maskImage: 'linear-gradient(to bottom, black 30%, transparent)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 30%, transparent)',
          }}
        />

        <div className="relative max-w-xl md:max-w-3xl mx-auto px-4 pt-8 md:pt-16 pb-5 md:pb-8 text-center">
          <p className="flex items-center justify-center gap-2.5 whitespace-nowrap text-[10px] sm:text-[11px] md:text-xs uppercase tracking-[0.2em] md:tracking-[0.3em] text-[#9A7430]">
            <span className="h-px w-6 bg-[#D4AF6A]" />
            Bespoke · Bulk · Ready-to-wear
            <span className="h-px w-6 bg-[#D4AF6A]" />
          </p>
          <h1 className="mt-4 font-serif text-[2.1rem] md:text-6xl lg:text-7xl font-semibold leading-[1.08] text-[hsl(var(--ink))]">
            Perfectly fitted.
            <span className="block text-[#B8893A]">From one outfit</span>
            <span className="block text-[#B8893A]">
              to <span className="italic">a hundred.</span>
            </span>
          </h1>
          <p className="mt-4 md:mt-6 whitespace-nowrap text-xs sm:text-sm md:text-base tracking-tight text-muted-foreground">
            Two photos, or type in your numbers.
          </p>
          <div className="mt-4 md:mt-6 grid grid-cols-2 gap-3 max-w-sm md:max-w-md mx-auto">
            <Link
              href="/measure"
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[hsl(var(--ink))] text-[hsl(var(--paper))] font-semibold py-3 md:py-3.5 text-sm md:text-base hover:opacity-90 transition-opacity"
            >
              <Camera className="h-4 w-4" /> Get measured
            </Link>
            <Link
              href="/measurements/manual"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[hsl(var(--ink))]/25 bg-white font-semibold py-3 md:py-3.5 text-sm md:text-base hover:border-[#B8893A] hover:text-[#B8893A] transition-colors"
            >
              <Ruler className="h-4 w-4" /> Enter manually
            </Link>
          </div>
        </div>

        {/* The range at a glance */}
        <div className="relative px-4 pb-7 md:pb-14 pt-1 md:pt-4">
          <GarmentIcons />
        </div>
        <div className="h-px bg-gradient-to-r from-transparent via-[#D4AF6A]/70 to-transparent" />
      </section>

      {/* Choose a style — four tall cards in two staggered columns */}
      <section className="max-w-xl md:max-w-5xl mx-auto px-4 pt-9 md:pt-16 pb-8 md:pb-14">
        <div className="mb-6 text-center">
          <p className="text-[11px] uppercase tracking-[0.28em] text-[#9A7430]">The collection</p>
          <h2 className="mt-1 font-serif text-2xl md:text-4xl font-semibold">Choose Style</h2>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-5">
          <div className="flex flex-col gap-3 md:contents">
            {LEFT.map((c, i) => (
              <CategoryTile key={c.key} label={c.label} href={c.href} fallback={c.fallback} image={covers[c.key]} tall={i === 1} className={c.order} />
            ))}
          </div>
          <div className="flex flex-col gap-3 mt-10 md:contents">
            {RIGHT.map((c, i) => (
              <CategoryTile key={c.key} label={c.label} href={c.href} fallback={c.fallback} image={covers[c.key]} tall={i === 0} className={c.order} />
            ))}
          </div>
        </div>

        {/* Browse by type */}
        <div className="mt-8">
          <p className="mb-3 text-center text-[11px] uppercase tracking-[0.28em] text-[#9A7430]">Browse by type</p>
          <div className="flex flex-wrap justify-center gap-2">
            {CLOTHING_TYPES.map((t) => {
              const Icon = TYPE_ICONS[t.icon] ?? ShirtFoldedIcon;
              return (
                <Link
                  key={t.label}
                  href={t.href}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--ink))]/15 bg-white px-3.5 md:px-4 py-1.5 md:py-2 text-[13px] md:text-sm font-medium text-[hsl(var(--ink))] transition-colors hover:border-[#B8893A] hover:text-[#B8893A]"
                >
                  <Icon size={16} weight="duotone" className="text-[#B8893A]" />
                  {t.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-6 md:mt-10 rounded-xl border border-border overflow-hidden flex md:max-w-2xl md:mx-auto">
          <div className="flex-1 p-4">
            <p className="font-serif text-lg font-semibold">Upload Your Style</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Do you have a specific style you want to sew? Upload it, then pay our quote under My Style Requests.
            </p>
          </div>
          <Link
            href="/request-style"
            aria-label="Upload your style"
            className="flex w-24 shrink-0 items-center justify-center bg-[#D4AF6A]/15 text-[#9A7430] hover:bg-[#D4AF6A]/25 transition-colors"
          >
            <ImagePlus className="h-8 w-8" />
          </Link>
        </div>
      </section>

      {(lowestPrice || reviews.length > 0) && (
        <section className="max-w-5xl mx-auto px-4 pb-8 text-center">
          {lowestPrice && (
            <p className="text-sm font-medium">
              Outfits from {formatNaira(lowestPrice)}. Each style shows its delivery time.
            </p>
          )}
          {reviews.length > 0 && (
            <div className="mt-5 grid gap-3 text-left md:grid-cols-3">
              {reviews.map((r) => (
                <Link key={r.id} href={`/shop/${r.product_id}`} className="rounded-xl border border-border bg-white p-4">
                  <p aria-label={`${r.rating} out of 5`} className="text-[#E0A82E]">{'★'.repeat(r.rating)}</p>
                  <p className="mt-1 text-sm line-clamp-3">{r.body}</p>
                  <p className="mt-2 text-xs text-muted-foreground">{r.author_name}, verified buyer</p>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Latest styles */}
      {latest.length > 0 && (
        <section className="max-w-5xl mx-auto px-4 py-8 md:py-14 border-t border-border">
          <div className="flex items-end justify-between mb-5">
            <h2 className="font-serif text-xl md:text-2xl font-semibold">Latest styles</h2>
            <Link href="/styles" className="text-sm font-semibold text-[hsl(var(--verified))] hover:underline">
              View all
            </Link>
          </div>
          <div className="flex gap-3 overflow-x-auto hide-scrollbar -mx-4 px-4 snap-x md:grid md:grid-cols-4 md:overflow-visible md:mx-0 md:px-0">
            {latest.map((s) => (
              <div key={s.id} className="w-40 shrink-0 snap-start md:w-auto">
                <StyleCard style={s} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* How it works */}
      <section id="how-it-works" className="max-w-5xl mx-auto px-4 py-10 md:py-16 border-t border-border scroll-mt-20">
        <h2 className="font-serif text-xl md:text-2xl font-semibold text-center mb-8">How it works</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {STEPS.map((step, i) => (
            <div key={step.title} className="rounded-sm border border-border bg-card p-4 md:p-5 text-center">
              <div className="mx-auto mb-3 h-11 w-11 rounded-full bg-[hsl(var(--verified))]/10 flex items-center justify-center">
                <step.icon className="h-5 w-5 text-[hsl(var(--verified))]" />
              </div>
              <p className="font-mono text-xs text-muted-foreground mb-1">Step {i + 1}</p>
              <p className="font-semibold text-sm mb-1">{step.title}</p>
              <p className="text-xs text-muted-foreground">{step.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 max-w-md mx-auto">
          <Link
            href="/measure"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[hsl(var(--ink))] text-[hsl(var(--paper))] font-semibold py-3.5 text-sm hover:opacity-90 transition-opacity"
          >
            <Camera className="h-4 w-4" /> Get measured
          </Link>
          <Link
            href="/measurements/manual"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[hsl(var(--ink))]/25 bg-white font-semibold py-3.5 text-sm hover:border-[#B8893A] hover:text-[#B8893A] transition-colors"
          >
            <Ruler className="h-4 w-4" /> Measure manually
          </Link>
        </div>
      </section>
    </div>
  );
}
