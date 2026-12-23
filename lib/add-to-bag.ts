import type { SupabaseClient } from '@supabase/supabase-js';

interface BagLine {
  userId: string;
  styleId?: string;
  productId?: string;
  color: string;
  notes: string | null;
  measurementProfileId?: string;
}

/**
 * Adds exactly what was chosen. A different measurement, material or size is its own
 * line. "Buy now" passes increment=false so repeating it doesn't double the order.
 * Returns false if it couldn't be saved.
 */
export async function addBagLine(supabase: SupabaseClient, line: BagLine, increment: boolean) {
  let lookup = supabase
    .from('cart_items')
    .select('id, quantity')
    .eq('user_id', line.userId)
    .eq(line.styleId ? 'style_id' : 'product_id', (line.styleId ?? line.productId)!)
    .eq('color', line.color);
  lookup = line.notes ? lookup.eq('customization_notes', line.notes) : lookup.is('customization_notes', null);
  if (line.styleId) {
    lookup = line.measurementProfileId
      ? lookup.eq('measurement_profile_id', line.measurementProfileId)
      : lookup.is('measurement_profile_id', null);
  }
  const { data, error } = await lookup.limit(1);
  if (error) return false;
  const existing = data?.[0];

  if (existing) {
    if (!increment) return true;
    const result = await supabase
      .from('cart_items')
      .update({ quantity: Math.min(existing.quantity + 1, 20) })
      .eq('id', existing.id);
    return !result.error;
  }

  const result = await supabase.from('cart_items').insert({
    user_id: line.userId,
    style_id: line.styleId ?? null,
    product_id: line.productId ?? null,
    measurement_profile_id: line.measurementProfileId || null,
    customization_notes: line.notes,
    color: line.color,
    quantity: 1,
  });
  return !result.error;
}
