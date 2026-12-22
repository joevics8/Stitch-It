'use client';

import { useEffect, useState } from 'react';
import Script from 'next/script';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';
import { formatNaira, type CartItem } from '@/lib/styles';
import { lineItemInfo } from '@/lib/cart';
import { LgaSelect } from '@/components/checkout/LgaSelect';
import { orderKind, NIGERIA_STATES, EXPRESS_DELIVERY_FEE } from '@/lib/orders';

declare global {
  interface Window {
    PaystackPop?: {
      setup: (options: Record<string, unknown>) => { openIframe: () => void };
    };
  }
}

export function CheckoutForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<CartItem[]>([]);
  const [profiles, setProfiles] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [state, setState] = useState('');
  const [lga, setLga] = useState('');
  const [town, setTown] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [express, setExpress] = useState(searchParams.get('express') === '1');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMessage, setCouponMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scriptReady, setScriptReady] = useState(false);

  // Coming back to checkout in the same session: the script is already on the page.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.PaystackPop) setScriptReady(true);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase.from('cart_items').select('*, styles(*), products(*)').order('created_at', { ascending: false }),
      supabase.auth.getUser(),
      supabase.from('measurement_profiles').select('id, name').order('created_at', { ascending: false }),
    ]).then(([cartRes, userRes, profilesRes]) => {
      setItems((cartRes.data as unknown as CartItem[]) ?? []);
      setEmail(userRes.data.user?.email ?? '');
      setProfiles((profilesRes.data as { id: string; name: string }[]) ?? []);
      setLoading(false);
    });
  }, []);

  const subtotal = items.reduce((sum, item) => sum + (lineItemInfo(item)?.price ?? 0) * item.quantity, 0);
  const deliveryFee = Math.max(...items.map((i) => lineItemInfo(i)?.deliveryCost ?? 0), 0);
  const hasStyle = items.some((i) => i.style_id);
  const isExpress = express && hasStyle;
  const expressFee = isExpress ? EXPRESS_DELIVERY_FEE : 0;
  const discount = appliedCoupon?.discount ?? 0;
  const total = subtotal + deliveryFee + expressFee - discount;
  const missingMeasurement = items.some((i) => i.style_id && !i.measurement_profile_id);

  const setItemMeasurement = async (itemId: string, profileId: string) => {
    setItems((prev) =>
      prev.map((i) => (i.id === itemId ? { ...i, measurement_profile_id: profileId || null } : i))
    );
    const supabase = createClient();
    await supabase
      .from('cart_items')
      .update({ measurement_profile_id: profileId || null })
      .eq('id', itemId);
  };

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    setCouponBusy(true);
    setCouponMessage(null);
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponInput.trim(), subtotal }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedCoupon({ code: couponInput.trim().toUpperCase(), discount: data.discount });
        setCouponMessage({ text: `Coupon applied — you saved ${formatNaira(data.discount)}`, ok: true });
      } else {
        setAppliedCoupon(null);
        setCouponMessage({ text: data.message || 'Invalid coupon code', ok: false });
      }
    } catch {
      setCouponMessage({ text: 'Could not validate coupon. Please try again.', ok: false });
    } finally {
      setCouponBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!state || !address.trim()) {
      setError('Please fill in your delivery state and address.');
      return;
    }
    if (!/^\+?[0-9][0-9\s-]{6,17}$/.test(phone.trim())) {
      setError('Please enter a valid phone number so we can reach you about delivery.');
      return;
    }
    if (missingMeasurement) {
      setError('Please choose measurements for each outfit before placing your order.');
      return;
    }
    if (!email) {
      setError('Your account has no email on file — please contact support.');
      return;
    }
    const publicKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;
    if (!publicKey) {
      setError('Payment isn\u2019t set up yet: the Paystack public key is missing. Please contact support.');
      return;
    }
    if (!scriptReady || !window.PaystackPop) {
      setError('Payment is still loading. Please wait a moment and try again.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const res = await fetch('/api/orders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deliveryState: state,
          deliveryLga: lga,
          deliveryTown: town,
          deliveryAddress: address,
          expressDelivery: isExpress,
          couponCode: appliedCoupon?.code,
          customerPhone: phone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create your order.');

      const order = data.order;

      const handler = window.PaystackPop.setup({
        key: publicKey,
        email,
        amount: Math.round(order.total * 100),
        ref: order.payment_reference,
        currency: 'NGN',
        onClose: () => setBusy(false),
        callback: async (response: { reference: string }) => {
          try {
            const verifyRes = await fetch('/api/paystack/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ reference: response.reference }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.error || 'Payment verification failed.');
            }
            router.push(`/orders/${verifyData.orderId}`);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Payment verification failed.');
            setBusy(false);
          }
        },
      });
      handler.openIframe();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading&hellip;
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <p className="text-sm text-muted-foreground">Your bag is empty.</p>
      </div>
    );
  }

  return (
    <div className="max-w-lg md:max-w-2xl lg:max-w-5xl mx-auto px-4 py-10 pb-32 md:pb-16">
      <Script
        src="https://js.paystack.co/v1/inline.js"
        onLoad={() => setScriptReady(true)}
        // onLoad only fires the first time the script is added; onReady fires on every visit.
        onReady={() => setScriptReady(true)}
        strategy="afterInteractive"
      />

      <h1 className="font-serif text-2xl font-semibold mb-6">
        {{ tailored: 'Confirm your outfit', store: 'Confirm your order', mixed: 'Confirm your order' }[orderKind(items)]}
      </h1>

      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-sm border border-[hsl(var(--rust))] bg-[hsl(var(--rust))]/5 p-3 text-sm text-[hsl(var(--rust))]">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10 lg:items-start">
      <div>
      {[
        {
          title: 'Tailored for you',
          note: 'Sewn to your measurements. Full refund only if you cancel before production begins.',
          group: items.filter((i) => i.style_id),
        },
        {
          title: 'From the store',
          note: 'Ready-made. Can be returned within 24 hours of delivery, in the same condition.',
          group: items.filter((i) => !i.style_id),
        },
      ]
        .filter((section) => section.group.length > 0)
        .map((section) => (
          <div key={section.title} className="rounded-sm border border-border p-4 mb-6">
            <p className="text-sm font-semibold">{section.title}</p>
            <p className="text-xs text-muted-foreground mt-1 mb-3">{section.note}</p>
            <div className="space-y-2">
              {section.group.map((item) => {
                const info = lineItemInfo(item);
                if (!info) return null;
                const timeline = item.styles?.delivery_timeline ?? item.products?.delivery_timeline;
                return (
                  <div key={item.id} className="flex justify-between text-sm">
                    <span className="text-muted-foreground min-w-0 pr-2">
                      {info.name} {item.color && item.color !== 'Default' && `(${item.color})`}
                      {item.quantity > 1 && ` ×${item.quantity}`}
                      {timeline && <span className="block text-xs">Delivery: {timeline}</span>}
                    </span>
                    <span className="font-medium shrink-0">{formatNaira(info.price * item.quantity)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

      <Link href="/cart" className="-mt-3 mb-6 inline-block text-xs font-medium text-[hsl(var(--verified))]">
        Edit bag
      </Link>

      {items.some((i) => i.style_id) && (
        <div className="mb-6">
          <p className="text-sm font-semibold mb-2">Measurements for your outfit</p>
          <div className="space-y-3">
            {items
              .filter((i) => i.style_id)
              .map((item) => (
                <div key={item.id}>
                  <Label className="text-xs">
                    {item.styles?.name}
                    {item.color ? ` (${item.color})` : ''}
                  </Label>
                  {profiles.length === 0 ? (
                    <p className="text-xs text-muted-foreground mt-1">
                      No saved measurements yet.{' '}
                      <Link href="/measure" className="text-[hsl(var(--verified))] font-medium">
                        Get measured first &rarr;
                      </Link>
                    </p>
                  ) : (
                    <select
                      value={item.measurement_profile_id ?? ''}
                      onChange={(e) => setItemMeasurement(item.id, e.target.value)}
                      className="mt-1 w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm"
                    >
                      <option value="">Select measurements</option>
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {item.customization_notes && (
                    <p className="text-xs text-muted-foreground mt-1">{item.customization_notes}</p>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      <div className="space-y-4 mb-6">
        <p className="text-sm font-semibold">Delivery Address</p>
        <div>
          <Label className="text-xs">State</Label>
          <select
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              setLga(''); // the old area may not be in the new state
            }}
            className="mt-1 w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm"
          >
            <option value="">Select State</option>
            {NIGERIA_STATES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">LGA / Area</Label>
            <LgaSelect key={state} state={state} value={lga} onChange={setLga} />
          </div>
          <div>
            <Label className="text-xs">Town</Label>
            <Input value={town} onChange={(e) => setTown(e.target.value)} placeholder="Type in town" className="mt-1" />
          </div>
        </div>
        <div>
          <Label className="text-xs">Address</Label>
          <textarea
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            rows={2}
            className="mt-1 w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm"
          />
        </div>
        <div>
          <Label className="text-xs">Phone number (for delivery)</Label>
          <Input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 0803 123 4567"
            className="mt-1"
          />
        </div>
        {hasStyle && (
          <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={express} onChange={(e) => setExpress(e.target.checked)} />
          Express sewing and delivery (1 week) — +{formatNaira(EXPRESS_DELIVERY_FEE)}
        </label>
        )}
      </div>

      </div>

      <div className="lg:sticky lg:top-24">
      <div className="mb-6">
        <p className="text-sm font-semibold mb-2">Coupon code</p>
        <div className="flex gap-2">
          <Input
            value={couponInput}
            onChange={(e) => setCouponInput(e.target.value)}
            placeholder="Enter coupon"
            disabled={!!appliedCoupon}
            className="flex-1"
          />
          <Button
            type="button"
            variant="outline"
            disabled={couponBusy || !couponInput.trim() || !!appliedCoupon}
            onClick={handleApplyCoupon}
          >
            {couponBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Apply'}
          </Button>
        </div>
        {couponMessage && (
          <p className={`text-xs mt-1.5 ${couponMessage.ok ? 'text-[hsl(var(--verified))]' : 'text-[hsl(var(--rust))]'}`}>
            {couponMessage.text}
          </p>
        )}
      </div>

      <div className="rounded-sm border border-border p-4 mb-6 space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Item price</span>
          <span>{formatNaira(subtotal)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Delivery fee</span>
          <span>{formatNaira(deliveryFee)}</span>
        </div>
        {hasStyle && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">Express delivery</span>
            <span>{formatNaira(expressFee)}</span>
          </div>
        )}
        {discount > 0 && (
          <div className="flex justify-between text-[hsl(var(--verified))]">
            <span>Coupon ({appliedCoupon?.code})</span>
            <span>-{formatNaira(discount)}</span>
          </div>
        )}
        <div className="flex justify-between font-semibold pt-2 border-t border-border">
          <span>Grand Total</span>
          <span className="text-[hsl(var(--verified))]">{formatNaira(total)}</span>
        </div>
      </div>

      <Button className="w-full" disabled={busy} onClick={handlePlaceOrder}>
        {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
        {busy ? 'Processing…' : 'Place Order'}
      </Button>
      </div>
      </div>
    </div>
  );
}
