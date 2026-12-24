import { deliveryFeeFor, toStateFees } from '@/lib/delivery';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { EXPRESS_DELIVERY_FEE, type MeasurementSnapshot, type OrderItem } from '@/lib/orders';
import { MEASUREMENT_FIELDS, type MeasurementProfile } from '@/lib/measurements';
import type { CartItem } from '@/lib/styles';
import { lineItemInfo } from '@/lib/cart';
import { allowRequest } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,17}$/;

function snapshotMeasurements(profile: MeasurementProfile): MeasurementSnapshot {
  const values: Record<string, number> = {};
  for (const field of MEASUREMENT_FIELDS) {
    const raw = profile[field.key];
    if (raw !== null && raw !== undefined && raw !== '' && !Number.isNaN(Number(raw))) {
      values[field.key] = Number(raw);
    }
  }
  return {
    name: profile.name,
    unit: profile.unit,
    values,
    source: profile.source,
    confidence: profile.ai_confidence,
    notes: profile.ai_notes,
  };
}

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }

  if (!(await allowRequest(supabase, user.id, 'order_create', 20))) {
    return NextResponse.json({ error: 'Too many order attempts. Please try again later.' }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const {
    deliveryState,
    deliveryLga,
    deliveryTown,
    deliveryAddress,
    customerPhone,
    expressDelivery,
    couponCode,
  } = body ?? {};

  if (!deliveryState || !deliveryAddress?.trim()) {
    return NextResponse.json({ error: 'Delivery state and address are required.' }, { status: 400 });
  }
  const phone = typeof customerPhone === 'string' ? customerPhone.trim() : '';
  if (!PHONE_PATTERN.test(phone)) {
    return NextResponse.json({ error: 'Please enter a valid phone number for delivery.' }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: 'Ordering is not configured on the server yet.' }, { status: 500 });
  }

  const { data: cartData, error: cartError } = await supabase
    .from('cart_items')
    .select('*, styles(*), products(*)')
    .eq('user_id', user.id);

  if (cartError) {
    return NextResponse.json({ error: 'Could not load your bag.' }, { status: 500 });
  }

  const cartItems = (cartData ?? []) as unknown as CartItem[];
  if (cartItems.length === 0) {
    return NextResponse.json({ error: 'Your bag is empty.' }, { status: 400 });
  }

  // Quantities come from a user-writable table: never trust them.
  if (cartItems.some((c) => !Number.isInteger(c.quantity) || c.quantity < 1 || c.quantity > 20)) {
    return NextResponse.json({ error: 'Your bag has an invalid quantity. Please review it.' }, { status: 400 });
  }

  // Only items that are still on sale can be ordered.
  const unavailable = cartItems.filter((c) => (c.styles && !c.styles.is_active) || (c.products && !c.products.is_active));
  if (unavailable.length > 0) {
    const names = unavailable.map((c) => c.styles?.name ?? c.products?.name ?? 'an item').join(', ');
    return NextResponse.json({ error: `No longer available: ${names}. Please remove it from your bag.` }, { status: 400 });
  }

  // Made-to-measure styles can't be sewn without measurements.
  const styleItems = cartItems.filter((c) => c.style_id);
  const missing = styleItems.filter((c) => !c.measurement_profile_id);
  if (missing.length > 0) {
    const names = missing.map((c) => c.styles?.name ?? 'a style').join(', ');
    return NextResponse.json(
      { error: `Please choose measurements for: ${names}.` },
      { status: 400 }
    );
  }

  const profileIds = Array.from(new Set(styleItems.map((c) => c.measurement_profile_id as string)));
  const profileById = new Map<string, MeasurementProfile>();
  if (profileIds.length > 0) {
    const { data: profileRows } = await supabase
      .from('measurement_profiles')
      .select('*')
      .in('id', profileIds);
    for (const row of (profileRows ?? []) as MeasurementProfile[]) profileById.set(row.id, row);
    if (profileById.size !== profileIds.length) {
      return NextResponse.json(
        { error: 'One of the selected measurement profiles no longer exists. Please choose again.' },
        { status: 400 }
      );
    }
  }

  const items: OrderItem[] = [];
  for (const c of cartItems) {
    const info = lineItemInfo(c);
    if (!info) continue;
    const profile = c.measurement_profile_id ? profileById.get(c.measurement_profile_id) : undefined;
    items.push({
      style_id: c.style_id,
      product_id: c.product_id,
      name: info.name,
      // Inline data-URI images would bloat every order row.
      image: info.image && !info.image.startsWith('data:') ? info.image : null,
      price: info.price,
      quantity: c.quantity,
      color: c.color,
      customization_notes: c.customization_notes,
      measurement_profile_id: c.measurement_profile_id,
      measurements: profile ? snapshotMeasurements(profile) : null,
    });
  }

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const { data: feeRows, error: feeError } = await supabase.from('delivery_fees').select('state, fee');
  if (feeError) return NextResponse.json({ error: 'Could not work out delivery. Please try again.' }, { status: 500 });
  const deliveryFee = deliveryFeeFor(
    Math.max(...cartItems.map((c) => lineItemInfo(c)?.deliveryCost ?? 0), 0),
    toStateFees(feeRows),
    deliveryState
  );
  // Express speeds up sewing, so it only applies when the bag has a tailored item.
  const isExpress = !!expressDelivery && styleItems.length > 0;
  const expressFee = isExpress ? EXPRESS_DELIVERY_FEE : 0;

  let discount = 0;
  let appliedCouponCode: string | null = null;
  if (couponCode) {
    const { data: couponResult } = await supabase
      .rpc('validate_coupon', { coupon_code: couponCode, order_subtotal: subtotal })
      .single<{ valid: boolean; discount: number; message: string }>();
    if (couponResult?.valid) {
      discount = couponResult.discount;
      appliedCouponCode = String(couponCode).toUpperCase();
    } else {
      return NextResponse.json(
        { error: couponResult?.message || 'Invalid or expired coupon code.' },
        { status: 400 }
      );
    }
  }

  const total = Math.max(subtotal + deliveryFee + expressFee - discount, 0);
  const reference = `SI-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const { data: order, error: insertError } = await admin
    .from('orders')
    .insert({
      user_id: user.id,
      customer_email: user.email,
      customer_phone: phone,
      items,
      subtotal,
      delivery_fee: deliveryFee,
      express_delivery: isExpress,
      express_fee: expressFee,
      delivery_state: deliveryState,
      delivery_lga: deliveryLga || null,
      delivery_town: deliveryTown || null,
      delivery_address: String(deliveryAddress).trim(),
      coupon_code: appliedCouponCode,
      discount,
      total,
      payment_reference: reference,
      payment_status: 'pending',
    })
    .select()
    .single();

  if (insertError || !order) {
    return NextResponse.json({ error: 'Could not create order.' }, { status: 500 });
  }

  return NextResponse.json({ order });
}
