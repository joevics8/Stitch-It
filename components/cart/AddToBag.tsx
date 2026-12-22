'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, ShoppingBag, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';

const COLORS = ['Default', 'Black', 'Blue', 'Red', 'Green', 'Purple', 'Yellow', 'Grey'];

interface MeasurementOption {
  id: string;
  name: string;
}

interface Props {
  styleId?: string;
  productId?: string;
  showMeasurements?: boolean;
  showColor?: boolean;
  /** Product-specific options. When given they replace the generic colour list / add a size picker. */
  sizes?: string[];
  colors?: string[];
  payLabel?: string;
}

export function AddToBag({
  styleId,
  productId,
  showMeasurements = false,
  showColor = true,
  sizes = [],
  colors = [],
  payLabel = 'Buy Now',
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const colorOptions = colors.length > 0 ? colors : showColor ? COLORS : [];
  const [color, setColor] = useState(colors[0] ?? 'Default');
  const [size, setSize] = useState('');
  const [measurementProfiles, setMeasurementProfiles] = useState<MeasurementOption[]>([]);
  const [measurementProfileId, setMeasurementProfileId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (!showMeasurements) return;
    const supabase = createClient();
    supabase
      .from('measurement_profiles')
      .select('id, name')
      .order('created_at', { ascending: false })
      .then(({ data }) => setMeasurementProfiles((data as MeasurementOption[]) ?? []));
  }, [showMeasurements]);

  const addToBag = async (redirectToBag: boolean) => {
    if (sizes.length > 0 && !size) {
      setError('Please choose a size first.');
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setBusy(false);
      router.push(`/login?redirect=${encodeURIComponent(pathname || '/cart')}`);
      return;
    }

    const note = size ? `Size: ${size}` : null;

    const matchColumn = styleId ? 'style_id' : 'product_id';
    const matchValue = styleId ?? productId;

    let lookup = supabase
      .from('cart_items')
      .select('id, quantity')
      .eq('user_id', user.id)
      .eq(matchColumn, matchValue!)
      .eq('color', color);
    lookup = note ? lookup.eq('customization_notes', note) : lookup.is('customization_notes', null);
    if (styleId) {
      lookup = measurementProfileId
        ? lookup.eq('measurement_profile_id', measurementProfileId)
        : lookup.is('measurement_profile_id', null);
    }
    const { data: matches } = await lookup.limit(1);
    const existing = matches?.[0];

    const result = existing
      ? await supabase
          .from('cart_items')
          .update({ quantity: existing.quantity + 1 })
          .eq('id', existing.id)
      : await supabase.from('cart_items').insert({
          user_id: user.id,
          style_id: styleId ?? null,
          product_id: productId ?? null,
          measurement_profile_id: measurementProfileId || null,
          customization_notes: note,
          color,
          quantity: 1,
        });

    setBusy(false);
    if (result.error) {
      setError('Could not add this to your bag. Please try again.');
      return;
    }

    if (redirectToBag) {
      router.push('/cart');
    } else {
      setAdded(true);
    }
  };

  return (
    <div>
      {error && (
        <div className="mb-3 flex items-start gap-2 rounded-sm border border-[hsl(var(--rust))] bg-[hsl(var(--rust))]/5 p-3 text-sm text-[hsl(var(--rust))]">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {sizes.length > 0 && (
        <>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Choose size</p>
          <div className="flex flex-wrap gap-2 mb-4">
            {sizes.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setSize(sz)}
                className={`min-w-[2.75rem] text-xs font-medium px-3 py-1.5 rounded-sm border transition-colors ${
                  size === sz
                    ? 'border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/10 text-[hsl(var(--verified))]'
                    : 'border-border'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </>
      )}

      {colorOptions.length > 0 && (
        <>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            Choose color
          </p>
          <div className="flex flex-wrap gap-2 mb-4">
            {colorOptions.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`text-xs font-medium px-3 py-1.5 rounded-sm border transition-colors ${
                  color === c
                    ? 'border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/10 text-[hsl(var(--verified))]'
                    : 'border-border'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </>
      )}

      {showMeasurements && (
        <>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
            Measurements to use
          </p>
          <select
            value={measurementProfileId}
            onChange={(e) => setMeasurementProfileId(e.target.value)}
            className="w-full mb-4 rounded-sm border border-border bg-background px-3 py-2.5 text-sm"
          >
            <option value="">
              {measurementProfiles.length === 0 ? 'No saved measurements yet' : 'Select measurements'}
            </option>
            {measurementProfiles.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </>
      )}

      {added ? (
        <div className="flex items-center gap-2 rounded-sm border border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/5 p-3 text-sm text-[hsl(var(--verified))]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Added to your bag
        </div>
      ) : (
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" disabled={busy} onClick={() => addToBag(false)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ShoppingBag className="h-4 w-4 mr-2" />}
            Add to Bag
          </Button>
          <Button className="flex-1" disabled={busy} onClick={() => addToBag(true)}>
            {payLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
