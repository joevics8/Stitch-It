-- Applied to the live project on 2026-12-19.
-- Quantities must be sane: a negative quantity could offset another line's price.
update public.cart_items set quantity = 1 where quantity < 1;
update public.cart_items set quantity = 20 where quantity > 20;
alter table public.cart_items
  add constraint cart_items_quantity_check check (quantity between 1 and 20);
