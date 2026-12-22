import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AddToBag } from '@/components/cart/AddToBag';
import { ImageGallery } from '@/components/products/ImageGallery';
import { formatNaira, type Style } from '@/lib/styles';

export const dynamic = 'force-dynamic';

async function getStyle(id: string): Promise<Style | null> {
  const supabase = createClient();
  const { data } = await supabase.from('styles').select('*').eq('id', id).single();
  return (data as Style) ?? null;
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const style = await getStyle(params.id);
  return { title: style?.name ?? 'Style Details' };
}

export default async function StyleDetailsPage({ params }: { params: { id: string } }) {
  const style = await getStyle(params.id);
  if (!style) notFound();


  return (
    <div className="max-w-lg md:max-w-5xl mx-auto pb-16 md:grid md:grid-cols-2 md:gap-10 md:px-6 md:py-8 md:items-start">
      <div className="md:sticky md:top-24 md:overflow-hidden md:rounded-sm">
        <ImageGallery images={style.images} alt={style.name} aspect="aspect-[3/4]" shareable />
      </div>

      <div className="px-4 py-5 md:p-0">
        <h1 className="font-serif text-xl font-semibold mb-2">{style.name}</h1>
        <div className="flex items-baseline gap-2 mb-5">
          {style.compare_at_price && style.compare_at_price > style.price && (
            <span className="text-sm text-muted-foreground line-through">
              {formatNaira(style.compare_at_price)}
            </span>
          )}
          <span className="text-xl font-semibold text-[hsl(var(--verified))]">
            {formatNaira(style.price)}
          </span>
        </div>

        {style.description && (
          <>
            <p className="text-sm font-semibold border-t border-border pt-4 mb-2">Item Description</p>
            <p className="text-sm text-muted-foreground leading-relaxed mb-6">{style.description}</p>
          </>
        )}

        <div className="rounded-sm border border-border divide-y divide-border mb-6">
          {style.materials.length > 0 && (
            <div className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-muted-foreground">Materials</span>
              <span className="font-medium text-right">{style.materials.join(', ')}</span>
            </div>
          )}
          <div className="flex items-center justify-between px-4 py-3 text-sm">
            <span className="text-muted-foreground">Fabric Details</span>
            <span className="font-medium">{style.fabric_details ?? 'On request'}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3 text-sm">
            <span className="text-muted-foreground">Delivery Timeline</span>
            <span className="font-medium">{style.delivery_timeline ?? '—'}</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3 text-sm">
            <span className="text-muted-foreground">Delivery Cost</span>
            <span className="font-medium">
              {style.delivery_cost ? formatNaira(style.delivery_cost) : '—'}
            </span>
          </div>
        </div>

        <AddToBag styleId={style.id} showMeasurements showColor />
      </div>
    </div>
  );
}
