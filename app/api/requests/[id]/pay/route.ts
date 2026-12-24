import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowRequest } from '@/lib/rate-limit';
import { MEASUREMENT_FIELDS, type MeasurementProfile } from '@/lib/measurements';

export const dynamic = 'force-dynamic';

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Turns an accepted quote into an order. The price comes from the database, never the browser. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('Please sign in.', 401);
  if (!(await allowRequest(supabase, user.id, 'order_create', 20))) return fail('Too many attempts. Try again later.', 429);

  const { state, address, phone, profileId } = (await req.json().catch(() => null)) ?? {};
  if (typeof state !== 'string' || !state || typeof address !== 'string' || !address.trim()) return fail('Enter your delivery state and address.');
  if (typeof phone !== 'string' || !/^\+?[0-9][0-9\s-]{6,17}$/.test(phone.trim())) return fail('Enter a valid phone number.');

  const { data: request } = await supabase.from('style_requests').select('*').eq('id', params.id).eq('user_id', user.id).maybeSingle();
  if (!request || request.status !== 'quoted' || !(request.quote_amount > 0)) return fail('This quote is no longer available.');

  const admin = createAdminClient();
  const { data: paid, error: paidError } = await admin
    .from('orders').select('id').eq('user_id', user.id).eq('payment_status', 'paid')
    .contains('items', JSON.stringify([{ style_id: request.id }])).limit(1);
  if (paidError) return fail('Could not check your orders.', 500);
  if (paid?.length) return fail('You have already paid for this request.');

  let profile: MeasurementProfile | null = null;
  if (profileId) {
    const { data } = await supabase.from('measurement_profiles').select('*').eq('id', profileId).eq('user_id', user.id).maybeSingle();
    profile = data as MeasurementProfile | null;
  }
  if (!profile && request.for_self !== false && request.quantity === 1) return fail('Choose your measurements.');

  const measurements = profile && {
    name: profile.name,
    unit: profile.unit,
    values: Object.fromEntries(MEASUREMENT_FIELDS.filter((f) => Number(profile![f.key]) > 0).map((f) => [f.key, Number(profile![f.key])])),
    source: profile.source,
    confidence: profile.ai_confidence,
    notes: profile.ai_notes,
  };

  const { data: order, error } = await admin
    .from('orders')
    .insert({
      user_id: user.id,
      customer_email: user.email,
      customer_phone: phone.trim(),
      items: [{
        style_id: request.id, product_id: null, quote: true, image: null, color: null, quantity: 1,
        name: request.quantity > 1 ? `Custom style × ${request.quantity}` : 'Custom style',
        price: request.quote_amount, customization_notes: request.description,
        measurement_profile_id: profile?.id ?? null, measurements,
      }],
      subtotal: request.quote_amount, delivery_fee: 0, express_delivery: false, express_fee: 0, discount: 0,
      total: request.quote_amount,
      delivery_state: state, delivery_address: address.trim(),
      payment_reference: `SIQ-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      payment_status: 'pending',
    })
    .select()
    .single();
  if (error || !order) return fail('Could not create the order.', 500);
  return NextResponse.json({ order });
}
