import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

// Takes only an id and reads the record itself. Each record is announced once,
// so calling this URL by hand can't be used to send made-up or repeated messages.
Deno.serve(async (req) => {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const chat = Deno.env.get('TELEGRAM_CHAT_ID');
  if (!token || !chat) return new Response('Telegram secrets not set', { status: 503 });

  const { type, id } = await req.json().catch(() => ({}));
  if ((type !== 'order' && type !== 'request') || typeof id !== 'string') return new Response('Bad request', { status: 400 });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const table = type === 'order' ? 'orders' : 'style_requests';
  let claim = db.from(table).update({ notified_at: new Date().toISOString() }).eq('id', id).is('notified_at', null);
  if (type === 'order') claim = claim.eq('payment_status', 'paid');
  const { data } = await claim.select().maybeSingle();
  if (!data) return new Response('Nothing to send');

  const naira = (n: number) => `₦${Number(n).toLocaleString('en-NG')}`;
  const text =
    type === 'order'
      ? [
          `💰 Paid order ${data.payment_reference}: ${naira(data.total)}`,
          ...data.items.map((i: { name: string; quantity: number }) => `• ${i.name} × ${i.quantity}`),
          `${data.customer_phone ?? ''} ${[data.delivery_lga, data.delivery_state].filter(Boolean).join(', ')}`,
        ].join('\n')
      : [`✂️ New style request (qty ${data.quantity})`, data.description, data.phone, data.delivery_location ?? ''].join('\n');

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text: text.slice(0, 3900) }),
  });
  if (!res.ok) {
    await db.from(table).update({ notified_at: null }).eq('id', id);
    return new Response('Telegram rejected the message', { status: 502 });
  }
  return new Response('Sent');
});
