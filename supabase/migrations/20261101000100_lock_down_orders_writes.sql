-- Applied to the live project on 2026-12-19.
-- APPLY THIS ONLY AFTER the new order routes are deployed and
-- SUPABASE_SERVICE_ROLE_KEY is set on Vercel.
--
-- Orders are now created and settled by server routes using the service role.
-- Removing these policies means customers can no longer insert forged "paid"
-- orders or edit the total of their own pending order through the public API.
drop policy if exists "Users can insert own orders" on public.orders;
drop policy if exists "Users can update own pending orders" on public.orders;
