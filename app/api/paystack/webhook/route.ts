import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { expectedKobo, settleOrderAsPaid } from '@/lib/paystack';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Paystack calls this server-to-server when a charge succeeds, so an order is
 * still confirmed if the customer closes their browser before /verify runs.
 * Register https://<your-domain>/api/paystack/webhook in the Paystack dashboard.
 */
export async function POST(req: NextRequest) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({ error: 'Not configured.' }, { status: 500 });
  }

  const raw = await req.text();
  const signature = req.headers.get('x-paystack-signature') ?? '';
  const expected = crypto.createHmac('sha512', secretKey).update(raw).digest('hex');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
  }

  let event: { event?: string; data?: { reference?: string; amount?: number; currency?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Bad payload.' }, { status: 400 });
  }

  if (event.event === 'charge.success' && event.data?.reference) {
    let admin;
    try {
      admin = createAdminClient();
    } catch {
      return NextResponse.json({ error: 'Not configured.' }, { status: 500 });
    }

    const { data: order } = await admin
      .from('orders')
      .select('id, user_id, total, payment_status')
      .eq('payment_reference', event.data.reference)
      .maybeSingle();

    if (
      order &&
      order.payment_status !== 'paid' &&
      event.data.currency === 'NGN' &&
      event.data.amount === expectedKobo(order.total)
    ) {
      const settled = await settleOrderAsPaid(admin, order);
      if (!settled.ok) {
        // Non-2xx makes Paystack retry later.
        return NextResponse.json({ error: 'Could not settle order.' }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ received: true });
}
