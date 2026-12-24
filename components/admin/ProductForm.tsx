'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';
import { errorText, parseMoney, uploadImageItems, type ImageItem } from '@/lib/admin-form';
import { ImagePicker } from '@/components/admin/ImagePicker';
import { FormMessage } from '@/components/admin/FormMessage';
import { PRODUCT_CATEGORIES, type Product } from '@/lib/products';

interface Props {
  product?: Product;
}

/** "S, M, L" or one per line → ["S","M","L"], without blanks or duplicates. */
function splitList(input: string): string[] {
  return Array.from(new Set(input.split(/[,\n]/).map((v) => v.trim()).filter(Boolean)));
}

export function ProductForm({ product }: Props) {
  const router = useRouter();
  const isEdit = !!product;

  const [name, setName] = useState(product?.name ?? '');
  const [category, setCategory] = useState<Product['category']>(product?.category ?? 'bags');
  const [gender, setGender] = useState<Product['gender']>(product?.gender ?? 'unisex');
  const [price, setPrice] = useState(product?.price?.toString() ?? '');
  const [compareAtPrice, setCompareAtPrice] = useState(product?.compare_at_price?.toString() ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [sizeGuide, setSizeGuide] = useState(product?.size_guide ?? '');
  const [brief, setBrief] = useState(product?.brief ?? '');
  const [sizes, setSizes] = useState((product?.sizes ?? []).join(', '));
  const [colors, setColors] = useState((product?.colors ?? []).join(', '));
  const [deliveryCost, setDeliveryCost] = useState(product?.delivery_cost ? String(product.delivery_cost) : '');
  const [deliveryTimeline, setDeliveryTimeline] = useState(product?.delivery_timeline ?? '');
  const [cancellationPolicy, setCancellationPolicy] = useState(product?.cancellation_policy ?? '');
  const [isNew, setIsNew] = useState(product?.is_new ?? true);
  const [isActive, setIsActive] = useState(product?.is_active ?? true);
  const [images, setImages] = useState<ImageItem[]>(
    (product?.images ?? []).map((url, i) => ({ id: `e${i}`, url }))
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = parseMoney(price);
    const compareNum = compareAtPrice.trim() ? parseMoney(compareAtPrice) : null;
    const deliveryNum = deliveryCost.trim() ? parseMoney(deliveryCost) : 0;
    if (!name.trim()) return setError('Please enter the product name.');
    if (priceNum === null || priceNum <= 0) return setError('Please enter a valid price, e.g. 15000.');
    if (compareAtPrice.trim() && compareNum === null) return setError('The compare-at price is not a valid number.');
    if (deliveryNum === null) return setError('The delivery cost is not a valid number.');
    setBusy(true);
    setError(null);

    const supabase = createClient();
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Not signed in.');

      const finalImages = await uploadImageItems(supabase, 'products', user.id, images);

      const payload = {
        name: name.trim(),
        category,
        gender,
        price: priceNum,
        compare_at_price: compareNum,
        description: description.trim() || null,
        brief: brief.trim() || null,
        size_guide: sizeGuide.trim() || null,
        sizes: splitList(sizes),
        colors: splitList(colors),
        delivery_cost: deliveryNum,
        delivery_timeline: deliveryTimeline.trim() || null,
        cancellation_policy: cancellationPolicy.trim() || null,
        is_new: isNew,
        is_active: isActive,
        images: finalImages,
      };

      const result = isEdit
        ? await supabase.from('products').update(payload).eq('id', product!.id)
        : await supabase.from('products').insert(payload);

      if (result.error) throw result.error;
      router.push('/admin/products');
      router.refresh();
    } catch (err) {
      console.error('Product save failed', err);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-xl space-y-5">

      <ImagePicker items={images} onChange={setImages} />

      <div>
        <Label htmlFor="name" className="text-sm font-semibold">Name</Label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required className="mt-1.5" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label className="text-sm font-semibold">Category</Label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Product['category'])}
            className="mt-1.5 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm capitalize"
          >
            {PRODUCT_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-sm font-semibold">Gender</Label>
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value as Product['gender'])}
            className="mt-1.5 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm capitalize"
          >
            <option value="unisex">Unisex</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="price" className="text-sm font-semibold">Price (₦)</Label>
          <Input id="price" type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required className="mt-1.5" />
        </div>
        <div>
          <Label htmlFor="compareAtPrice" className="text-sm font-semibold">Compare-at price (₦)</Label>
          <Input id="compareAtPrice" type="text" inputMode="decimal" value={compareAtPrice} onChange={(e) => setCompareAtPrice(e.target.value)} className="mt-1.5" />
        </div>
      </div>

      <div>
        <Label htmlFor="description" className="text-sm font-semibold">Description</Label>
        <textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          className="mt-1.5 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
        />
      </div>

      <div>
        <Label htmlFor="brief" className="text-sm font-semibold">Brief</Label>
        <textarea
          id="brief"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={2}
          placeholder="Short highlights: material, finish, care…"
          className="mt-1.5 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="sizes" className="text-sm font-semibold">Sizes</Label>
          <Input id="sizes" value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="S, M, L, XL" className="mt-1.5" />
          <p className="mt-1 text-xs text-muted-foreground">Comma-separated. Leave empty if not needed.</p>
        </div>
        <div>
          <Label htmlFor="colors" className="text-sm font-semibold">Colours</Label>
          <Input id="colors" value={colors} onChange={(e) => setColors(e.target.value)} placeholder="Black, Gold, Brown" className="mt-1.5" />
          <p className="mt-1 text-xs text-muted-foreground">Comma-separated.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="deliveryCost" className="text-sm font-semibold">Delivery cost (₦)</Label>
          <Input id="deliveryCost" type="text" inputMode="decimal" value={deliveryCost} onChange={(e) => setDeliveryCost(e.target.value)} placeholder="0" className="mt-1.5" />
        </div>
        <div>
          <Label htmlFor="deliveryTimeline" className="text-sm font-semibold">Delivery timeline</Label>
          <Input id="deliveryTimeline" value={deliveryTimeline} onChange={(e) => setDeliveryTimeline(e.target.value)} placeholder="3–5 working days" className="mt-1.5" />
        </div>
      </div>

      <div>
        <Label htmlFor="sizeGuide" className="text-sm font-semibold">Size guide (optional)</Label>
        <textarea id="sizeGuide" value={sizeGuide} onChange={(e) => setSizeGuide(e.target.value)} rows={3} placeholder="e.g. M fits waist 76–84 cm" className="mt-1.5 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm" />
      </div>

      <div>
        <Label htmlFor="cancellation" className="text-sm font-semibold">Order cancellation policy</Label>
        <textarea
          id="cancellation"
          value={cancellationPolicy}
          onChange={(e) => setCancellationPolicy(e.target.value)}
          rows={2}
          placeholder="e.g. Orders can be cancelled before they are shipped."
          className="mt-1.5 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm"
        />
      </div>

      <p className="text-xs text-muted-foreground">
        Ratings and review counts come from real customer reviews and update automatically.
      </p>

      <div className="flex items-center gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isNew} onChange={(e) => setIsNew(e.target.checked)} />
          Mark as New
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Active (visible in shop)
        </label>
      </div>

      <FormMessage error={error} />
      <Button type="submit" disabled={busy} className="w-full sm:w-auto">
        {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
        {isEdit ? 'Save Changes' : 'Add Product'}
      </Button>
    </form>
  );
}
