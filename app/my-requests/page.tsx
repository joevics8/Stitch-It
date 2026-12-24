import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { PayQuote } from '@/components/request-style/PayQuote';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { formatNaira } from '@/lib/styles';
import type { MeasurementProfile } from '@/lib/measurements';

export const dynamic = 'force-dynamic';

export default async function MyRequestsPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/my-requests');

  // Filter by user: an admin can read everyone's rows.
  const [requests, orders, profiles] = await Promise.all([
    supabase.from('style_requests').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
    supabase.from('orders').select('id, items').eq('user_id', user.id).eq('payment_status', 'paid'),
    supabase.from('measurement_profiles').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
  ]);
  const paidOrder = (requestId: string) =>
    (orders.data ?? []).find((o) => (o.items as { style_id: string | null }[]).some((i) => i.style_id === requestId));

  return (
    <div className="mx-auto max-w-lg px-4 py-8 pb-32">
      <h1 className="mb-5 font-serif text-2xl font-semibold">My style requests</h1>
      {requests.error && <p className="text-sm">Could not load your requests. Please refresh.</p>}
      {!requests.error && !requests.data?.length && (
        <p className="text-sm text-muted-foreground">
          No requests yet. <Link href="/request-style" className="underline">Request a style</Link>
        </p>
      )}
      <div className="space-y-4">
        {(requests.data ?? []).map((r) => {
          const order = paidOrder(r.id);
          const status = order ? 'Paid' : r.status === 'quoted' && r.quote_amount ? 'Quote ready' : r.status === 'cancelled' ? 'Cancelled' : 'Waiting for quote';
          return (
            <div key={r.id} className="rounded-lg border border-border bg-white p-4 text-sm">
              <p className="text-xs font-semibold text-[hsl(var(--verified))]">{status}</p>
              <p className="mt-1">{r.description}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(r.created_at).toLocaleDateString('en-GB')}, quantity {r.quantity}
                {r.delivery_location && `, ${r.delivery_location}`}
              </p>
              {r.quote_amount && r.status !== 'cancelled' && (
                <p className="mt-2 text-lg font-semibold">{formatNaira(r.quote_amount)}</p>
              )}
              {r.quote_note && <p className="text-xs text-muted-foreground">{r.quote_note}</p>}
              {order ? (
                <Link href={`/orders/${order.id}`} className="mt-2 inline-block underline">View order</Link>
              ) : (
                r.status === 'quoted' && r.quote_amount && (
                  <PayQuote
                    requestId={r.id}
                    amount={r.quote_amount}
                    phone={r.phone}
                    needsMeasurement={r.for_self !== false && r.quantity === 1}
                    profiles={(profiles.data ?? []) as MeasurementProfile[]}
                  />
                )
              )}
            </div>
          );
        })}
      </div>
      <WhatsAppButton text="Hello, I have a question about my style request." />
    </div>
  );
}
