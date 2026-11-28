-- Already applied to the live project. Kept here for reproducibility.
alter table public.orders add column if not exists customer_phone text;

create table if not exists public.api_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  created_at timestamptz not null default now()
);
create index if not exists api_usage_user_endpoint_time_idx on public.api_usage(user_id, endpoint, created_at desc);
alter table public.api_usage enable row level security;
create policy "Users can insert own api usage" on public.api_usage for insert with check (auth.uid() = user_id);
create policy "Users can view own api usage" on public.api_usage for select using (auth.uid() = user_id);

create or replace function public.is_admin() returns boolean language sql security definer set search_path = public stable as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;
create policy "Admins can view all profiles" on public.profiles for select using (public.is_admin());
