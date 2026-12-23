'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/lib/supabase/client';
import { errorText, parseMoney } from '@/lib/admin-form';
import { FormMessage } from '@/components/admin/FormMessage';

export function CreateCouponForm() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(null);
    const value = parseMoney(discountValue);
    if (!code.trim()) return setError('Please enter a coupon code.');
    if (value === null || value <= 0) return setError('Please enter a discount value greater than 0.');
    if (discountType === 'percent' && value > 100) return setError('A percentage discount can\u2019t be more than 100.');
    setBusy(true);
    setError(null);
    const supabase = createClient();
    // End-of-day, so a coupon "expiring 25 Dec" still works all day on the 25th.
    const expiry = expiresAt ? new Date(`${expiresAt}T23:59:59`).toISOString() : null;
    const { error: insertError } = await supabase.from('coupons').insert({
      code: code.trim(),
      discount_type: discountType,
      discount_value: value,
      expires_at: expiry,
    });
    setBusy(false);
    if (insertError) {
      console.error('Coupon create failed', insertError);
      setError(/duplicate|unique/i.test(insertError.message) ? 'That code already exists.' : errorText(insertError, 'Could not create coupon.'));
      return;
    }
    setSuccess(`Coupon ${code.trim().toUpperCase()} created.`);
    setCode('');
    setDiscountValue('');
    setExpiresAt('');
    router.refresh();
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-wrap items-end gap-3 mb-8 p-4 rounded-2xl bg-white shadow-sm border border-border">
      <div>
        <Label className="text-xs">Code</Label>
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. WELCOME10" className="mt-1 w-40" />
      </div>
      <div>
        <Label className="text-xs">Type</Label>
        <select
          value={discountType}
          onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed')}
          className="mt-1 rounded-xl border border-border bg-white px-3 py-2 text-sm h-10"
        >
          <option value="percent">Percent off</option>
          <option value="fixed">Fixed amount off (₦)</option>
        </select>
      </div>
      <div>
        <Label className="text-xs">Value</Label>
        <Input
          type="text"
          inputMode="decimal"
          value={discountValue}
          onChange={(e) => setDiscountValue(e.target.value)}
          placeholder={discountType === 'percent' ? '10' : '2000'}
          className="mt-1 w-28"
        />
      </div>
      <div>
        <Label className="text-xs">Expires (optional)</Label>
        <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className="mt-1" />
      </div>
      <Button type="submit" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
        Add Coupon
      </Button>
      <div className="w-full">
        <FormMessage error={error} success={success} />
      </div>
    </form>
  );
}
