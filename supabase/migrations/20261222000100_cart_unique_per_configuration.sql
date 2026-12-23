-- One bag line per configuration (not just per style and colour), so different
-- measurements or materials can be ordered together. measurement_profile_id is left
-- nullable-distinct so deleting a saved measurement never violates the index.
drop index if exists public.cart_items_user_style_color_uidx;
drop index if exists public.cart_items_user_product_color_uidx;
drop index if exists public.cart_items_user_style_config_uidx;
drop index if exists public.cart_items_user_product_config_uidx;

create unique index cart_items_user_style_config_uidx on public.cart_items (
  user_id, style_id, color, measurement_profile_id, coalesce(customization_notes, '')
) where style_id is not null;

create unique index cart_items_user_product_config_uidx on public.cart_items (
  user_id, product_id, color, coalesce(customization_notes, '')
) where product_id is not null;
