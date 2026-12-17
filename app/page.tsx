import Link from 'next/link';
import { Metadata } from 'next';
import { ArrowRight, Camera, ImagePlus, Ruler, ShieldCheck, Sparkles, Scissors, Truck } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { StyleCard } from '@/components/styles/StyleCard';
import type { Style } from '@/lib/styles';

export const metadata: Metadata = {
  title: 'Stitch-It — Get Measured, Get Styled',
  description: 'Get your measurements from two photos, browse styles, or request a custom design — all in one place.',
  alternates: { canonical: '/' },
};

export const revalidate = 300;

const CATEGORIES = [
  { label: 'Female', href: '/styles?gender=female', gradient: 'from-[#7A3B5E] to-[#3E1F33]' },
  { label: 'Male', href: '/styles?gender=male', gradient: 'from-[#8A3A2C] to-[#3D1712]' },
  { label: 'Kids', href: '/styles?gender=kid', gradient: 'from-[#2E4B5E] to-[#152530]' },
];

const STEPS = [
  { icon: Ruler, title: 'Enter your height', desc: 'Used to scale every other measurement accurately.' },
  { icon: Camera, title: 'Take two photos', desc: 'Front and side, in fitted clothing. A timer lets you shoot solo.' },
  { icon: Sparkles, title: 'Get measured', desc: 'Chest, waist, hip, sleeve, inseam and more — editable.' },
  { icon: Scissors, title: 'Pick a style', desc: 'Choose fabric and colour. We sew it to your numbers.' },
];

async function getFeaturedStyles(): Promise<Style[]> {
  try {
    const supabase = createClient();
    const { data } = await supabase
      .from('styles')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(8);
    return (data ?? []) as Style[];
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const styles = await getFeaturedStyles();

  return (
    <div>
      {/* Hero — primary action first */}
      <section className="relative border-b border-border bg-dot-grid bg-hero-glow overflow-hidden">
        <div className="max-w-3xl mx-auto px-4 py-12 md:py-20 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[hsl(var(--verified))] mb-4">
            Made-to-measure, no tape measure
          </p>
          <h1 className="font-serif text-3xl md:text-5xl font-semibold leading-[1.1] text-[hsl(var(--ink))]">
            Get measured. Choose a style.{' '}
            <span className="italic text-[hsl(var(--verified))]">Get sewn.</span>
          </h1>
          <p className="mt-4 text-base md:text-lg text-muted-foreground max-w-md mx-auto">
            Two photos and your height are all it takes.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href="/measure"
              className="inline-flex items-center justify-center gap-2 rounded-sm bg-[hsl(var(--ink))] text-[hsl(var(--paper))] font-semibold px-6 py-3.5 hover:opacity-90 transition-opacity"
            >
              Get my measurements <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/styles"
              className="inline-flex items-center justify-center gap-2 rounded-sm border border-[hsl(var(--ink))]/20 bg-[hsl(var(--paper))] font-semibold px-6 py-3.5 hover:border-[hsl(var(--verified))] hover:text-[hsl(var(--verified))] transition-colors"
            >
              Browse styles
            </Link>
          </div>
        </div>
        <div className="relative border-t border-border">
          <div className="max-w-3xl mx-auto px-4 py-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs font-mono text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[hsl(var(--seal))]" strokeWidth={1.75} />
              Photos used only to estimate measurements
            </span>
            <span className="flex items-center gap-1.5">
              <Truck className="h-3.5 w-3.5 text-[hsl(var(--seal))]" strokeWidth={1.75} />
              Delivery timeline shown per style
            </span>
          </div>
        </div>
      </section>

      {/* Featured styles — real products, not blank gradients */}
      {styles.length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pt-12">
          <div className="flex items-end justify-between mb-5">
            <h2 className="font-serif text-xl md:text-2xl font-semibold">Latest styles</h2>
            <Link href="/styles" className="text-sm font-semibold text-[hsl(var(--verified))] hover:underline">
              View all
            </Link>
          </div>
          <div className="flex gap-3 overflow-x-auto hide-scrollbar -mx-4 px-4 snap-x md:grid md:grid-cols-4 md:overflow-visible md:mx-0 md:px-0">
            {styles.map((s) => (
              <div key={s.id} className="w-40 shrink-0 snap-start md:w-auto">
                <StyleCard style={s} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Browse by category */}
      <section className="max-w-4xl mx-auto px-4 py-12">
        <h2 className="font-serif text-xl md:text-2xl font-semibold mb-5">Shop by who it&rsquo;s for</h2>
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          {CATEGORIES.map((cat) => (
            <Link
              key={cat.href}
              href={cat.href}
              className={`relative h-32 sm:h-44 rounded-sm overflow-hidden bg-gradient-to-br ${cat.gradient} flex items-end p-3 sm:p-4 group`}
            >
              <span className="text-white font-serif text-base sm:text-lg font-semibold leading-tight relative z-10">
                {cat.label}
              </span>
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />
            </Link>
          ))}
        </div>

        <div className="mt-4 rounded-sm border border-border overflow-hidden flex flex-col sm:flex-row">
          <div className="flex-1 p-5">
            <p className="font-semibold mb-1">Have a design in mind?</p>
            <p className="text-sm text-muted-foreground">
              Upload a reference photo and we&rsquo;ll quote it for you.
            </p>
          </div>
          <Link
            href="/request-style"
            className="flex items-center justify-center gap-2 bg-[hsl(var(--verified))]/10 text-[hsl(var(--verified))] font-semibold px-6 py-4 sm:py-0 shrink-0 hover:bg-[hsl(var(--verified))]/15 transition-colors"
          >
            <ImagePlus className="h-5 w-5" />
            Request a Style
          </Link>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="max-w-4xl mx-auto px-4 py-12 border-t border-border scroll-mt-20">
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
        <Link
          href="/measure"
          className="mt-8 flex items-center justify-center gap-2 w-full sm:w-auto sm:mx-auto sm:max-w-xs rounded-sm bg-[hsl(var(--verified))] text-white font-semibold py-3.5 px-6 hover:opacity-90 transition-opacity"
        >
          Start measuring <ArrowRight className="h-4 w-4" />
        </Link>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Prefer a tape measure?{' '}
          <Link href="/measurements/manual" className="underline">
            Enter measurements manually
          </Link>
        </p>
      </section>
    </div>
  );
}
