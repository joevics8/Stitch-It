'use client';

import { useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatNaira } from '@/lib/styles';
import { NIGERIA_STATES } from '@/lib/orders';
import type { MeasurementProfile } from '@/lib/measurements';

interface Props { requestId: string; amount: number; phone: string; needsMeasurement: boolean; profiles: MeasurementProfile[] }

export function PayQuote({ requestId, amount, phone, needsMeasurement, profiles }: Props) {
  const router = useRouter();
  const [form, setForm] = useState({ state: '', address: '', phone, profileId: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = 'w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm';

  const pay = async () => {
    const key = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;
    if (!key || !window.PaystackPop) return setError('Payment is not ready. Please refresh and try again.');
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/requests/${requestId}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      setError(data?.error ?? 'Could not start the payment.');
      return setBusy(false);
    }
    window.PaystackPop.setup({
      key,
      email: data.order.customer_email,
      amount: Math.round(data.order.total * 100),
      ref: data.order.payment_reference,
      currency: 'NGN',
      onClose: () => setBusy(false),
      callback: async (response: { reference: string }) => {
        const verify = await fetch('/api/paystack/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference: response.reference }),
        }).catch(() => null);
        const result = await verify?.json().catch(() => null);
        if (verify?.ok && result?.success) router.push(`/orders/${result.orderId}`);
        else {
          setError('We could not confirm the payment yet. Do not pay again; refresh shortly.');
        }
      },
    }).openIframe();
  };

  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3">
      <Script src="https://js.paystack.co/v1/inline.js" strategy="afterInteractive" />
      {needsMeasurement &&
        (profiles.length ? (
          <select aria-label="Measurements" value={form.profileId} onChange={(e) => setForm({ ...form, profileId: e.target.value })} className={field}>
            <option value="">Select measurements</option>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        ) : (
          <Link href="/measurements" className="block text-[hsl(var(--verified))] underline">Add your measurements first</Link>
        ))}
      <select aria-label="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={field}>
        <option value="">Delivery state</option>
        {NIGERIA_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <Input aria-label="Delivery address" placeholder="Delivery address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
      <Input aria-label="Phone" type="tel" placeholder="Phone number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      {error && <p role="alert" className="text-[hsl(var(--rust))]">{error}</p>}
      <Button className="h-12 w-full" disabled={busy} onClick={pay}>{busy ? 'Processing…' : `Pay ${formatNaira(amount)}`}</Button>
    </div>
  );
}
