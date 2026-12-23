import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { formatNaira } from '@/lib/styles';
import { MEASUREMENT_FIELDS } from '@/lib/measurements';
import { returnWindowText, type Order } from '@/lib/orders';
import { OrderStatusSelect } from '@/components/admin/OrderStatusSelect';

export const dynamic = 'force-dynamic';

const FIELD_LABELS: Record<string, string> = Object.fromEntries(
  MEASUREMENT_FIELDS.map((f) => [f.key as string, f.label])
);

export default async function AdminOrderSheetPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data } = await supabase.from('orders').select('*').eq('id', params.id).single();
  if (!data) notFound();
  const order = data as Order;

  return (
    <div className="max-w-2xl">
      <Link
        href="/admin/orders"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground mb-4 hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" /> All orders
      </Link>

      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Order sheet</h1>
          <p className="text-xs font-mono text-muted-foreground mt-1">{order.payment_reference}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Payment: <span className="font-semibold capitalize">{order.payment_status}</span>
          </p>
          {returnWindowText(order) && (
            <p className="text-xs text-muted-foreground mt-0.5">{returnWindowText(order)}</p>
          )}
        </div>
        <OrderStatusSelect orderId={order.id} status={order.status} />
      </div>

      <div className="rounded-2xl bg-white shadow-sm border border-border p-4 mb-4 text-sm space-y-1">
        <p className="font-semibold mb-1">Customer &amp; delivery</p>
        <p>{order.customer_email ?? '—'}</p>
        <p>
          {order.customer_phone ? (
            <a href={`tel:${order.customer_phone}`} className="text-[hsl(var(--verified))] font-medium">
              {order.customer_phone}
            </a>
          ) : (
            <span className="text-muted-foreground">No phone on file</span>
          )}
        </p>
        <p className="text-muted-foreground">
          {order.delivery_address}, {order.delivery_town && `${order.delivery_town}, `}
          {order.delivery_lga && `${order.delivery_lga}, `}
          {order.delivery_state}
        </p>
        {order.express_delivery && (
          <p className="text-xs font-semibold text-[hsl(var(--rust))]">EXPRESS DELIVERY (1 week)</p>
        )}
      </div>

      <div className="space-y-4 mb-4">
        {order.items.map((item, i) => (
          <div key={i} className="rounded-2xl bg-white shadow-sm border border-border p-4">
            <div className="flex justify-between gap-3 text-sm">
              <p className="font-semibold">
                {item.name}
                {item.quantity > 1 && ` ×${item.quantity}`}
              </p>
              <p className="font-medium shrink-0">{formatNaira(item.price * item.quantity)}</p>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {item.color && `Color: ${item.color}`}
              {item.color && item.customization_notes && ' · '}
              {item.customization_notes}
            </p>

            {item.measurements ? (
              <div className="mt-3">
                <p className="text-xs font-semibold mb-1">
                  Measurements: {item.measurements.name} ({item.measurements.unit})
                </p>
                {item.measurements.source === 'photo' && (
                  <p
                    className={`text-xs mb-2 rounded-xl border p-2 ${
                      item.measurements.confidence === 'high'
                        ? 'border-border text-muted-foreground'
                        : 'border-[hsl(var(--rust))] bg-[hsl(var(--rust))]/5 text-[hsl(var(--rust))]'
                    }`}
                  >
                    Photo-measured, confidence: {item.measurements.confidence ?? 'unknown'}.{' '}
                    {item.measurements.confidence === 'high'
                      ? 'Spot-check before cutting.'
                      : 'Confirm key numbers with the customer before cutting.'}
                    {item.measurements.notes ? ` ${item.measurements.notes}` : ''}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                  {Object.entries(item.measurements.values).map(([key, value]) => (
                    <div key={key} className="flex justify-between border-b border-border/50 py-0.5">
                      <span className="text-muted-foreground">{FIELD_LABELS[key] ?? key}</span>
                      <span className="font-mono">{value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              item.style_id && (
                <p className="text-xs text-[hsl(var(--rust))] mt-2">
                  No measurements attached to this item &mdash; contact the customer before sewing.
                </p>
              )
            )}
          </div>
        ))}
      </div>

      <div className="rounded-2xl bg-white shadow-sm border border-border p-4 text-sm space-y-1">
        <div className="flex justify-between"><span className="text-muted-foreground">Items</span><span>{formatNaira(order.subtotal)}</span></div>
        <div className="flex justify-between"><span className="text-muted-foreground">Delivery</span><span>{formatNaira(order.delivery_fee)}</span></div>
        {order.express_fee > 0 && (
          <div className="flex justify-between"><span className="text-muted-foreground">Express</span><span>{formatNaira(order.express_fee)}</span></div>
        )}
        {order.discount > 0 && (
          <div className="flex justify-between"><span className="text-muted-foreground">Coupon ({order.coupon_code})</span><span>-{formatNaira(order.discount)}</span></div>
        )}
        <div className="flex justify-between font-semibold pt-1 border-t border-border">
          <span>Total</span><span>{formatNaira(order.total)}</span>
        </div>
      </div>
    </div>
  );
}
