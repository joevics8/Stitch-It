-- Applied to the live project on 2026-12-19.
-- Updates must keep the row owned by the same user (no reassigning rows to someone else).
drop policy if exists "Users can update own cart items" on public.cart_items;
create policy "Users can update own cart items" on public.cart_items
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users can update own measurement profiles" on public.measurement_profiles;
create policy "Users can update own measurement profiles" on public.measurement_profiles
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
