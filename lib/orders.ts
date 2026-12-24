export interface MeasurementSnapshot {
  name: string;
  unit: 'cm' | 'in';
  values: Record<string, number>;
  /** How the numbers were produced; photo-derived ones need a tailor's check before cutting. */
  source?: 'manual' | 'photo';
  confidence?: 'low' | 'medium' | 'high' | null;
  notes?: string | null;
}

export interface OrderItem {
  /** A paid custom-style quote: it never came from the bag. */
  quote?: boolean;
  style_id: string | null;
  product_id: string | null;
  name: string;
  image: string | null;
  price: number;
  quantity: number;
  color: string | null;
  customization_notes?: string | null;
  measurement_profile_id?: string | null;
  /** Copy of the measurements at order time, so later edits/deletes don't change what gets sewn. */
  measurements?: MeasurementSnapshot | null;
}

export interface Order {
  id: string;
  user_id: string;
  customer_email: string | null;
  customer_phone: string | null;
  items: OrderItem[];
  subtotal: number;
  delivery_fee: number;
  express_delivery: boolean;
  express_fee: number;
  delivery_state: string | null;
  delivery_lga: string | null;
  delivery_town: string | null;
  delivery_address: string | null;
  coupon_code: string | null;
  discount: number;
  total: number;
  payment_reference: string | null;
  payment_status: 'pending' | 'paid' | 'failed';
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
  created_at: string;
  updated_at: string;
  delivered_at?: string | null;
}

export const NIGERIA_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT - Abuja', 'Gombe',
  'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
  'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto',
  'Taraba', 'Yobe', 'Zamfara',
];

export const EXPRESS_DELIVERY_FEE = 5000;

export const RETURN_WINDOW_HOURS = 24;

/** "22 Dec, 3:40 pm" in Nigerian time. */
export function formatLagosTime(date: Date): string {
  return date.toLocaleString('en-GB', {
    timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

/** Delivery and return-deadline text, or null if delivery hasn't been recorded. */
export function returnWindowText(order: Pick<Order, 'delivered_at' | 'items'>): string | null {
  if (!order.delivered_at) return null;
  const delivered = new Date(order.delivered_at);
  const text = `Delivered ${formatLagosTime(delivered)}.`;
  // Only ready-made accessories have the return window.
  if (!order.items.some((i) => i.product_id)) return text;
  const deadline = new Date(delivered.getTime() + RETURN_WINDOW_HOURS * 60 * 60 * 1000);
  const open = Date.now() < deadline.getTime();
  return `${text} Accessory returns ${open ? 'close' : 'closed'} ${formatLagosTime(deadline)}.`;
}

export type OrderKind = 'tailored' | 'store' | 'mixed';

export function orderKind(items: { style_id: string | null }[]): OrderKind {
  const tailored = items.filter((i) => i.style_id).length;
  if (tailored === 0) return 'store';
  return tailored === items.length ? 'tailored' : 'mixed';
}

export const ORDER_KIND_LABELS: Record<OrderKind, string> = {
  tailored: 'Tailored outfit',
  store: 'Store order',
  mixed: 'Tailored outfit + store items',
};

/** "Processing" means sewing for an outfit, and packing for a store item. */
export function orderStatusLabel(order: Pick<Order, 'status' | 'items'>): string {
  if (order.status !== 'processing') return order.status;
  const kind = orderKind(order.items);
  return kind === 'tailored' ? 'being sewn' : kind === 'store' ? 'being packed' : 'being prepared';
}
