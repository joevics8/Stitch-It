'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2, Loader2, Minus, Plus } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { formatNaira, type CartItem } from '@/lib/styles';
import { lineItemInfo } from '@/lib/cart';

export function CartItemRow({ item }: { item: CartItem }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Stay disabled until the refreshed bag arrives, then unlock the buttons again.
  const busy = saving || refreshing;

  const info = lineItemInfo(item);
  if (!info) return null;

  const save = async (quantity: number) => {
    setSaving(true);
    setError(null);
    const table = createClient().from('cart_items');
    const { error: saveError } =
      quantity < 1
        ? await table.delete().eq('id', item.id)
        : await table.update({ quantity }).eq('id', item.id);
    setSaving(false);
    if (saveError) {
      setError('Could not update your bag. Please try again.');
      return;
    }
    startRefresh(() => router.refresh());
  };

  const handleRemove = () => save(0);

  const handleQuantity = (delta: number) => {
    const next = item.quantity + delta;
    if (next <= 20) save(next);
  };

  return (
    <div className="flex gap-3 p-4 mb-3 rounded-2xl bg-white shadow-sm border border-border">
      <div className="h-20 w-16 rounded-lg bg-muted shrink-0 overflow-hidden">
        {info.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={info.image} alt={info.name} className="w-full h-full object-cover" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium line-clamp-2">{info.name}</p>
        {item.color && <p className="text-xs text-muted-foreground mt-1">Color: {item.color}</p>}
        {item.customization_notes && <p className="text-xs text-muted-foreground">{item.customization_notes}</p>}
        {error && <p role="alert" className="text-xs text-[hsl(var(--rust))]">{error}</p>}
        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-2 rounded-full bg-[hsl(var(--paper))] border border-border px-1">
            <button
              onClick={() => handleQuantity(-1)}
              disabled={busy}
              aria-label="Decrease quantity"
              className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="text-xs font-medium w-4 text-center">{item.quantity}</span>
            <button
              onClick={() => handleQuantity(1)}
              disabled={busy}
              aria-label="Increase quantity"
              className="h-7 w-7 flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
          <p className="text-sm font-semibold text-[hsl(var(--verified))]">
            {formatNaira(info.price * item.quantity)}
          </p>
        </div>
      </div>
      <button
        onClick={handleRemove}
        disabled={busy}
        aria-label={`Remove ${info.name}`}
        className="self-start text-muted-foreground hover:text-[hsl(var(--rust))] transition-colors"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      </button>
    </div>
  );
}
