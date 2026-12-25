import { keyColumn } from '@/lib/slug';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { FavoriteButton } from '@/components/styles/FavoriteButton';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import Link from 'next/link';
import { StyleOrderPanel } from '@/components/styles/StyleOrderPanel';
import { ImageGallery } from '@/components/products/ImageGallery';
import { formatNaira, type Style } from '@/lib/styles';

export const dynamic = 'force-dynamic';

async function getStyle(id: string): Promise<Style | null> {
  const supabase = createClient();
  const { data } = await supabase.from('styles').select('*').eq(keyColumn(id), id).single();
  return (data as Style) ?? null;
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const style = await getStyle(params.id);
  if (!style) return { title: 'Style Details' };
  const description = `Made to measure: ${formatNaira(style.price)} at Stitch-It.`;
  const images = style.images.filter((url) => url.startsWith('http')).slice(0, 1);
  return {
    title: style.name,
    description,
    openGraph: { title: style.name, description, ...(images.length && { images }) },
    twitter: { card: 'summary_large_image', title: style.name, description, ...(images.length && { images }) },
  };
}

export default async function StyleDetailsPage({ params }: { params: { id: string } }) {
  const style = await getStyle(params.id);
  if (!style) notFound();
  // Old ID links move to the readable address.
  if (keyColumn(params.id) === 'id' && style.slug) permanentRedirect(`/styles/${style.slug}`);


  const onSale = style.compare_at_price && style.compare_at_price > style.price;
  const facts = [
    ['Fabric details', style.fabric_details ?? 'On request'],
    ['Delivery fee', style.delivery_cost ? formatNaira(style.delivery_cost) : 'Free'],
  ];

  return (
    <div className="mx-auto max-w-lg pb-24 md:grid md:max-w-5xl md:grid-cols-2 md:items-start md:gap-10 md:px-6 md:py-8">
      <div className="md:sticky md:top-24 md:overflow-hidden md:rounded-2xl">
        <ImageGallery images={style.images} alt={style.name} aspect="aspect-[4/5]" shareable />
      </div>

      <div className="px-4 pt-5 md:px-0 md:pt-0">
        <div className="flex items-start justify-between gap-3">
          <h1 className="font-serif text-2xl font-semibold leading-tight">{style.name}</h1>
          <FavoriteButton styleId={style.id} className="h-10 w-10 shrink-0 rounded-full border border-border flex items-center justify-center" />
        </div>
        <p className="mt-2 flex items-baseline gap-3">
          <span className="text-2xl font-semibold">{formatNaira(style.price)}</span>
          {onSale && (
            <span className="text-sm text-muted-foreground line-through">{formatNaira(style.compare_at_price!)}</span>
          )}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Sewn to your measurements. Delivery: {style.delivery_timeline ?? 'timeline confirmed after you order'}.
        </p>

        {style.description && <p className="mt-4 text-sm leading-relaxed">{style.description}</p>}

        {/* A stitched seam separates the outfit from the choices you make about it. */}
        <div aria-hidden className="my-6 border-t-2 border-dashed border-[hsl(var(--seal))]/50" />

        <StyleOrderPanel styleId={style.id} materials={style.materials} />
        <WhatsAppButton text={`Hello, I have a question about the style "${style.name}".`} />

        <dl className="mt-8 divide-y divide-border border-y border-border text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Full refund if you cancel before production begins. <Link href="/terms" className="underline">See terms</Link>
        </p>
      </div>
    </div>
  );
}
