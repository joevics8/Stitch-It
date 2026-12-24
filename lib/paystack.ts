import type { SupabaseClient } from '@supabase/supabase-js';

export interface PaystackTransaction {
  status: string;
  amount: number;
  currency: string;
  reference: string;
}

export function expectedKobo(total: number): number {
  return Math.round(total * 100);
}

/** Asks Paystack directly for the truth about a transaction. */
export async function fetchPaystackTransaction(
  reference: string,
  secretKey: string
): Promise<PaystackTransaction | null> {
  try {
    const res = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secretKey}` }, cache: 'no-store' }
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json?.status && json.data ? (json.data as PaystackTransaction) : null;
  } catch {
    return null;
  }
}

/**
 * Marks an order paid and removes the ordered items from the bag. Safe to call from
 * both the browser verify route and the webhook: only the call that flips the order
 * to paid touches the bag, and items added after the order was created are kept.
 */
export async function settleOrderAsPaid(
  admin: SupabaseClient,
  order: { id: string; user_id: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data, error } = await admin
    .from('orders')
    .update({ payment_status: 'paid', status: 'processing' })
    .eq('id', order.id)
    .neq('payment_status', 'paid')
    .select('created_at, items');
  if (error) return { ok: false, error: error.message };
  const paid = data?.[0];
  // A paid quote must not empty the bag.
  if (paid && !(paid.items as { quote?: boolean }[])?.some((i) => i.quote)) {
    await admin.from('cart_items').delete().eq('user_id', order.user_id).lte('created_at', paid.created_at);
  }
  return { ok: true };
}
