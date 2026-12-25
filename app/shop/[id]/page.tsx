import { keyColumn } from '@/lib/slug';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import Link from 'next/link';
import { DEFAULT_PRODUCT_DELIVERY_COST } from '@/lib/cart';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { BadgeCheck, ChevronDown, Star } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { AddToBag } from '@/components/cart/AddToBag';
import { ProductCard } from '@/components/products/ProductCard';
import { ImageGallery } from '@/components/products/ImageGallery';
import { ReviewForm } from '@/components/products/ReviewForm';
import { StarRating } from '@/components/products/StarRating';
import { formatNaira } from '@/lib/styles';
import type { Product, ProductReview } from '@/lib/products';

export const dynamic = 'force-dynamic';

async function getProduct(id: string): Promise<Product | null> {
  const supabase = createClient();
  const { data } = await supabase.from('products').select('*').eq(keyColumn(id), id).single();
  return (data as Product) ?? null;
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const product = await getProduct(params.id);
  if (!product) return { title: 'Product Details' };
  const description = `Shop: ${formatNaira(product.price)} at Stitch-It.`;
  const images = product.images.filter((url) => url.startsWith('http')).slice(0, 1);
  return {
    title: product.name,
    description,
    openGraph: { title: product.name, description, ...(images.length && { images }) },
    twitter: { card: 'summary_large_image', title: product.name, description, ...(images.length && { images }) },
  };
}

function Section({ title, children, open = false }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-b border-border">
      <summary className="flex cursor-pointer list-none items-center justify-between py-3.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-4 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </details>
  );
}

export default async function ProductDetailsPage({ params }: { params: { id: string } }) {
  const product = await getProduct(params.id);
  if (!product || !product.is_active) notFound();
  // Old ID links move to the readable address.
  if (keyColumn(params.id) === 'id' && product.slug) permanentRedirect(`/shop/${product.slug}`);

  const supabase = createClient();
  const [{ data: reviewRows }, { data: sameCategory }, { data: others }] = await Promise.all([
    supabase
      .from('product_reviews')
      .select('*')
      .eq('product_id', product.id)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase
      .from('products')
      .select('*')
      .eq('is_active', true)
      .eq('category', product.category)
      .neq('id', product.id)
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('products')
      .select('*')
      .eq('is_active', true)
      .neq('category', product.category)
      .order('created_at', { ascending: false })
      .limit(8),
  ]);
  const reviews = (reviewRows ?? []) as ProductReview[];
  const recommended = [...((sameCategory ?? []) as Product[]), ...((others ?? []) as Product[])].slice(0, 8);

  const hasDiscount = product.compare_at_price && product.compare_at_price > product.price;
  const discountPct = hasDiscount ? Math.round((1 - product.price / product.compare_at_price!) * 100) : 0;

  return (
    <div className="max-w-lg md:max-w-5xl mx-auto pb-16 md:grid md:grid-cols-2 md:gap-10 md:px-6 md:py-8 md:items-start">
      <div className="md:sticky md:top-24 md:overflow-hidden md:rounded-2xl">
        <ImageGallery images={product.images} alt={product.name} discountPct={discountPct} shareable />
      </div>

      <div className="px-4 py-5 md:p-0">
        <p className="text-xs uppercase tracking-wide text-muted-foreground mb-1">{product.category}</p>
        <h1 className="font-serif text-xl font-semibold mb-2">{product.name}</h1>
        <div className="mb-2">
          <StarRating rating={product.rating} count={product.rating_count} />
        </div>
        <div className="flex items-baseline gap-2 mb-5">
          <span className="text-2xl font-semibold text-[hsl(var(--verified))]">{formatNaira(product.price)}</span>
          {hasDiscount && (
            <span className="text-sm text-muted-foreground line-through">{formatNaira(product.compare_at_price!)}</span>
          )}
        </div>

        <AddToBag productId={product.id} showColor={false} sizes={product.sizes} colors={product.colors} payLabel="Pay Now" />

        <div className="mt-6 border-t border-border">
          {product.description && (
            <Section title="Product Description" open>
              <p className="whitespace-pre-line">{product.description}</p>
            </Section>
          )}
          {product.sizes.length > 0 && (
            <Section title="Size">
              <p>Available sizes: {product.sizes.join(', ')}.</p>
            </Section>
          )}
          {product.brief && (
            <Section title="Brief">
              <p className="whitespace-pre-line">{product.brief}</p>
            </Section>
          )}
          <Section title="Delivery Cost">
            <p>
              {`${formatNaira(product.delivery_cost || DEFAULT_PRODUCT_DELIVERY_COST)} delivery.`}
              {product.delivery_timeline ? ` Expected delivery: ${product.delivery_timeline}.` : ''}
            </p>
          </Section>
          {product.cancellation_policy && (
            <Section title="Order Cancellation">
              <p className="whitespace-pre-line">{product.cancellation_policy}</p>
            </Section>
          )}
        </div>

        {product.sizes.length > 0 && (
          <Section title="Which size should I pick?">
            {product.size_guide && <p className="mb-2 whitespace-pre-line">{product.size_guide}</p>}
            <Link href="/measurements" className="underline">Check your saved measurements</Link>
            <WhatsAppButton label="Ask us about sizing" text={`Hello, which size of "${product.name}" should I pick?`} />
          </Section>
        )}

        {/* Ratings & reviews */}
        <section className="mt-8">
          <h2 className="font-serif text-lg font-semibold">Product Rating &amp; Reviews</h2>
          {product.rating_count > 0 ? (
            <p className="mt-1 flex items-center gap-2 text-sm">
              <span className="rounded-full bg-[#E0A82E]/15 px-2 py-0.5 font-semibold text-[#8a6310]">
                {Number(product.rating).toFixed(1)}/5
              </span>
              <span className="text-muted-foreground">({product.rating_count} rating{product.rating_count === 1 ? '' : 's'})</span>
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">No reviews yet — be the first.</p>
          )}

          <div className="mt-4 divide-y divide-border">
            {reviews.map((r) => (
              <article key={r.id} className="py-4">
                <div className="flex items-center justify-between">
                  <div className="flex gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} className={`h-4 w-4 ${n <= r.rating ? 'fill-[#E0A82E] text-[#E0A82E]' : 'text-muted-foreground/30'}`} />
                    ))}
                  </div>
                  <time className="text-xs text-muted-foreground">
                    {new Date(r.created_at).toLocaleDateString('en-GB')}
                  </time>
                </div>
                {r.title && <p className="mt-2 text-sm font-semibold">{r.title}</p>}
                {r.body && <p className="mt-1 text-sm text-muted-foreground">{r.body}</p>}
                {r.image_path && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={supabase.storage.from('review-photos').getPublicUrl(r.image_path).data.publicUrl}
                    alt={`Photo from ${r.author_name}`}
                    loading="lazy"
                    className="mt-2 h-32 w-32 rounded-lg object-cover"
                  />
                )}
                <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                  <span>by {r.author_name}</span>
                  {r.verified_purchase && (
                    <span className="flex items-center gap-1 font-medium text-[hsl(var(--verified))]">
                      <BadgeCheck className="h-4 w-4" /> Verified Purchase
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>

          <div className="mt-4">
            <div id="review" className="scroll-mt-24"><ReviewForm productId={product.id} /></div>
          </div>
        </section>

        {/* Recommended */}
        {recommended.length > 0 && (
          <section className="mt-10">
            <h2 className="font-serif text-lg font-semibold mb-3">Recommended for you</h2>
            <div className="-mx-4 flex gap-3 overflow-x-auto px-4 hide-scrollbar snap-x">
              {recommended.map((p) => (
                <div key={p.id} className="w-40 shrink-0 snap-start">
                  <ProductCard product={p} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
