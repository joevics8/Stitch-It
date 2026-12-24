'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { NIGERIA_STATES } from '@/lib/orders';

export default function DeliveryFeesPage() {
  const [fees, setFees] = useState<Record<string, string> | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    createClient().from('delivery_fees').select('*').then(({ data, error }) => {
      if (error) return setMessage('Could not load fees. Refresh before saving.');
      setFees(Object.fromEntries((data ?? []).map((r) => [r.state, String(r.fee)])));
    });
  }, []);

  const save = async (state: string) => {
    const value = fees?.[state]?.trim();
    const table = createClient().from('delivery_fees');
    if (value && !(Number.isInteger(Number(value)) && Number(value) >= 0)) return setMessage(`${state}: enter a whole number.`);
    const { error } = value ? await table.upsert({ state, fee: Number(value) }) : await table.delete().eq('state', state);
    setMessage(error ? `${state}: could not save.` : `${state} saved.`);
  };

  return (
    <div className="max-w-md">
      <h1 className="font-serif text-2xl font-semibold">Delivery fees by state</h1>
      <p className="my-2 text-sm text-muted-foreground">Leave a state blank to keep charging each item’s own delivery fee.</p>
      <p role="status" className="sticky top-0 bg-background py-1 text-sm font-medium">{message}</p>
      {fees && NIGERIA_STATES.map((state) => (
        <label key={state} className="flex items-center justify-between gap-3 border-b border-border py-2 text-sm">
          {state}
          <input
            type="number" min="0" placeholder="₦ default" value={fees[state] ?? ''}
            onChange={(e) => setFees({ ...fees, [state]: e.target.value })}
            onBlur={() => save(state)}
            className="w-32 rounded-sm border border-border px-2 py-1.5"
          />
        </label>
      ))}
    </div>
  );
}
