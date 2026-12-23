'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, ShoppingBag, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';
import { AddedToBag } from '@/components/cart/AddedToBag';
import { addBagLine } from '@/lib/add-to-bag';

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

    const ok = await addBagLine(
      supabase,
      { userId: user.id, styleId, productId, color, notes: note, measurementProfileId },
      !redirectToBag
    );

    setBusy(false);
    if (!ok) {
      setError('Could not add this to your bag. Please try again.');
      return;
    }

    if (redirectToBag) {
      router.push('/checkout');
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
                onClick={() => {
                  setSize(sz);
                  setAdded(false);
                }}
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
                onClick={() => {
                  setColor(c);
                  setAdded(false);
                }}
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
        <AddedToBag onAddAnother={() => setAdded(false)} />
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
