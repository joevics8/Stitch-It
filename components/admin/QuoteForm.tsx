'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export function QuoteForm({ requestId, amount, note }: { requestId: string; amount: number | null; note: string | null }) {
  const router = useRouter();
  const [price, setPrice] = useState(amount ? String(amount) : '');
  const [text, setText] = useState(note ?? '');
  const [message, setMessage] = useState('');
  const field = 'rounded-sm border border-border px-2 py-1.5 text-xs';

  const save = async () => {
    if (!(Number(price) > 0)) return setMessage('Enter a price.');
    const { error } = await createClient()
      .from('style_requests')
      .update({ quote_amount: Number(price), quote_note: text.trim() || null, status: 'quoted' })
      .eq('id', requestId);
    setMessage(error ? 'Could not save.' : 'Quote sent to the customer’s page.');
    router.refresh();
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <input type="number" min="1" aria-label="Quote in naira" placeholder="Total ₦, with delivery" value={price} onChange={(e) => setPrice(e.target.value)} className={`${field} w-40`} />
      <input aria-label="Note to customer" placeholder="Note (timeline etc.)" value={text} onChange={(e) => setText(e.target.value)} className={`${field} flex-1`} />
      <button type="button" onClick={save} className="rounded-full bg-[hsl(var(--ink))] px-3 py-1.5 text-xs font-semibold text-[hsl(var(--paper))]">Send quote</button>
      {message && <span className="text-xs">{message}</span>}
    </div>
  );
}
