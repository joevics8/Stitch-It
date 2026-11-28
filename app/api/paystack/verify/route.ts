import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { expectedKobo, fetchPaystackTransaction, settleOrderAsPaid } from '@/lib/paystack';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({ error: 'Payment is not configured.' }, { status: 500 });
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const reference = body?.reference;
  if (typeof reference !== 'string' || !reference) {
    return NextResponse.json({ error: 'Missing reference.' }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: 'Payments are not configured on the server yet.' }, { status: 500 });
  }

  // The reference must belong to the signed-in customer.
  const { data: order } = await admin
    .from('orders')
    .select('id, user_id, total, payment_status')
    .eq('payment_reference', reference)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
  }

  if (order.payment_status !== 'paid') {
    const txn = await fetchPaystackTransaction(reference, secretKey);
    if (!txn) {
      return NextResponse.json(
        { success: false, error: 'Could not reach the payment provider. If you were charged, your order will be confirmed automatically.' },
        { status: 502 }
      );
    }
    const valid =
      txn.status === 'success' && txn.currency === 'NGN' && txn.amount === expectedKobo(order.total);
    if (!valid) {
      if (txn.status === 'failed') {
        await admin
          .from('orders')
          .update({ payment_status: 'failed' })
          .eq('id', order.id)
          .eq('payment_status', 'pending');
      }
      return NextResponse.json({ success: false, error: 'Payment could not be verified.' }, { status: 400 });
    }
  }

  const settled = await settleOrderAsPaid(admin, order);
  if (!settled.ok) {
    return NextResponse.json({ success: false, error: 'Payment received but the order could not be updated. Please contact support.' }, { status: 500 });
  }

  return NextResponse.json({ success: true, orderId: order.id });
}
