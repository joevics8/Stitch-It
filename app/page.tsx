import Link from 'next/link';
import { Metadata } from 'next';
import {
  ArrowRight, Camera, Gem, GraduationCap, ImagePlus, Ruler, Scissors, ShoppingBag, Sparkles, Trophy, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { SERVICES } from '@/lib/services';
import { createClient } from '@/lib/supabase/server';
import { StyleCard } from '@/components/styles/StyleCard';
import type { Style } from '@/lib/styles';

export const metadata: Metadata = {
  title: 'Stitch-It — Get Measured, Get Styled',
  description: 'Get your measurements from two photos, browse styles, or request a custom design — all in one place.',
  alternates: { canonical: '/' },
};

const SERVICE_ICONS: Record<string, LucideIcon> = {
  bespoke: Scissors,
  bulk: Users,
  asoebi: Sparkles,
  'wedding-suits': Gem,
  'school-uniforms': GraduationCap,
  jerseys: Trophy,
  premade: ShoppingBag,
};

type CardKey = 'male' | 'female' | 'male_kids' | 'female_kids';

interface CategoryCard {
  key: CardKey;
  label: string;
  href: string;
  fallback: string;
}

// Left column: male then male kids. Right column (offset down): female then female kids.
const LEFT: CategoryCard[] = [
  { key: 'male', label: 'Browse Male Styles', href: '/styles?gender=male', fallback: 'from-[#8A3A2C] to-[#3D1712]' },
  { key: 'male_kids', label: 'Browse Male Kids Styles', href: '/styles?gender=kid&kid=male', fallback: 'from-[#2E4B5E] to-[#152530]' },
];
const RIGHT: CategoryCard[] = [
  { key: 'female', label: 'Browse Female Styles', href: '/styles?gender=female', fallback: 'from-[#7A3B5E] to-[#3E1F33]' },
  { key: 'female_kids', label: 'Browse Female Kids Styles', href: '/styles?gender=kid&kid=female', fallback: 'from-[#5E3A7A] to-[#2A1740]' },
];

const STEPS = [
  { icon: Ruler, title: 'Enter your height', desc: 'Used to scale every other measurement accurately.' },
  { icon: Camera, title: 'Take two photos', desc: 'Front and side, in fitted clothing. A timer lets you shoot solo.' },
  { icon: Sparkles, title: 'Get measured', desc: 'Chest, waist, hip, sleeve, inseam and more — editable.' },
  { icon: Scissors, title: 'Pick a style', desc: 'Choose fabric and colour. We sew it to your numbers.' },
];

export const revalidate = 300;

/** Newest active styles, plus the newest cover image for each of the four category cards. */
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

function CategoryTile({ card, image, tall }: { card: CategoryCard; image?: string; tall: boolean }) {
  return (
    <Link
      href={card.href}
      className={`group relative block overflow-hidden rounded-2xl bg-gradient-to-br ${card.fallback} ${
        tall ? 'aspect-[3/5]' : 'aspect-[3/4.2]'
      }`}
    >
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
      <span className="absolute bottom-3 left-3 right-3 font-serif text-lg font-semibold leading-tight text-white drop-shadow">
        {card.label}
      </span>
    </Link>
  );
}

export default async function HomePage() {
  const { latest, covers } = await getHomeData();

  return (
    <div>
      {/* Headline + everything we make */}
      <section className="border-b border-border bg-dot-grid bg-hero-glow">
        <div className="max-w-xl mx-auto px-4 pt-8 pb-7 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[hsl(var(--verified))] mb-3">
            Bespoke · Bulk · Ready-to-wear
          </p>
          <h1 className="font-serif text-3xl md:text-4xl font-semibold leading-[1.1] text-[hsl(var(--ink))]">
            Perfectly fitted.
            <br />
            From one outfit to{' '}
            <span className="italic text-[hsl(var(--verified))]">a hundred.</span>
          </h1>
          <p className="mt-3 text-sm md:text-base text-muted-foreground max-w-sm mx-auto">
            Tailor-made clothes, asoebi, uniforms and jerseys — sized from two photos on your phone. No tape measure,
            no fittings.
          </p>

          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {SERVICES.map((s) => {
              const Icon = SERVICE_ICONS[s.slug] ?? Scissors;
              return (
                <Link
                  key={s.slug}
                  href={s.href}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--ink))]/15 bg-[hsl(var(--paper))] px-3.5 py-2 text-sm font-medium hover:border-[hsl(var(--verified))] hover:text-[hsl(var(--verified))] transition-colors"
                >
                  <Icon className="h-4 w-4 text-[hsl(var(--verified))]" />
                  {s.label}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Choose a style — four tall cards in two staggered columns */}
      <section className="max-w-xl mx-auto px-4 pt-8 pb-8">
        <h2 className="font-serif text-xl md:text-2xl font-semibold text-center mb-5">Choose Style</h2>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-3">
            {LEFT.map((c, i) => (
              <CategoryTile key={c.key} card={c} image={covers[c.key]} tall={i === 1} />
            ))}
          </div>
          <div className="flex flex-col gap-3 mt-10">
            {RIGHT.map((c, i) => (
              <CategoryTile key={c.key} card={c} image={covers[c.key]} tall={i === 0} />
            ))}
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-border overflow-hidden flex">
          <div className="flex-1 p-4">
            <p className="font-semibold">Upload Your Style</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Do you have a specific style you want to sew? Upload it and we&rsquo;ll generate an invoice for you.
            </p>
          </div>
          <Link
            href="/request-style"
            aria-label="Upload your style"
            className="flex w-24 shrink-0 items-center justify-center bg-[hsl(var(--verified))]/10 text-[hsl(var(--verified))] hover:bg-[hsl(var(--verified))]/15 transition-colors"
          >
            <ImagePlus className="h-8 w-8" />
          </Link>
        </div>

        <div className="mt-5 rounded-2xl border border-border p-4">
          <p className="text-center font-serif text-lg font-semibold leading-snug">
            Measure with your phone or enter your measurements manually.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Link
              href="/measure"
              className="flex items-center justify-center gap-1.5 rounded-xl bg-[hsl(var(--ink))] text-[hsl(var(--paper))] font-semibold py-3 text-sm hover:opacity-90 transition-opacity"
            >
              <Camera className="h-4 w-4" /> Use my phone
            </Link>
            <Link
              href="/measurements/manual"
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[hsl(var(--ink))]/20 font-semibold py-3 text-sm hover:border-[hsl(var(--verified))] hover:text-[hsl(var(--verified))] transition-colors"
            >
              <Ruler className="h-4 w-4" /> Enter manually
            </Link>
          </div>
        </div>
      </section>

      {/* Latest styles */}
      {latest.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 py-8 border-t border-border">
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
      <section id="how-it-works" className="max-w-4xl mx-auto px-4 py-10 border-t border-border scroll-mt-20">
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
      </section>
    </div>
  );
}
