import type { CartItem } from './styles';

export interface LineItemInfo {
  name: string;
  price: number;
  image: string | null;
  deliveryCost: number;
}

/** Used when a product has no delivery fee set in admin. */
export const DEFAULT_PRODUCT_DELIVERY_COST = 1500;

export function lineItemInfo(item: CartItem): LineItemInfo | null {
  if (item.styles) {
    return {
      name: item.styles.name,
      price: item.styles.price,
      image: item.styles.images[0] ?? null,
      deliveryCost: item.styles.delivery_cost ?? 0,
    };
  }
  if (item.products) {
    return {
      name: item.products.name,
      price: item.products.price,
      image: item.products.images[0] ?? null,
      deliveryCost: item.products.delivery_cost || DEFAULT_PRODUCT_DELIVERY_COST,
    };
  }
  return null;
}
