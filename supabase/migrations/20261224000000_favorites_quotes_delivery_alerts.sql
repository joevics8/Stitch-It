create extension if not exists pg_net;

create table if not exists public.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  style_id uuid not null references public.styles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, style_id)
);
alter table public.favorites enable row level security;
drop policy if exists "Own favorites" on public.favorites;
create policy "Own favorites" on public.favorites for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.delivery_fees (
  state text primary key,
  fee integer not null check (fee >= 0)
);
alter table public.delivery_fees enable row level security;
drop policy if exists "Anyone reads delivery fees" on public.delivery_fees;
create policy "Anyone reads delivery fees" on public.delivery_fees for select using (true);
drop policy if exists "Admins manage delivery fees" on public.delivery_fees;
create policy "Admins manage delivery fees" on public.delivery_fees for all using (public.is_admin()) with check (public.is_admin());

alter table public.style_requests
  add column if not exists quote_amount numeric check (quote_amount > 0),
  add column if not exists quote_note text,
  add column if not exists notified_at timestamptz;
alter table public.orders add column if not exists notified_at timestamptz;

drop policy if exists "Users view own style requests" on public.style_requests;
create policy "Users view own style requests" on public.style_requests for select using (auth.uid() = user_id);

-- Customers must never set their own quote or status.
create or replace function public.protect_quote_fields() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.status = 'pending'; new.quote_amount = null; new.quote_note = null; new.notified_at = null;
    else
      new.status = old.status; new.quote_amount = old.quote_amount; new.quote_note = old.quote_note; new.notified_at = old.notified_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_quote_fields on public.style_requests;
create trigger protect_quote_fields before insert or update on public.style_requests
  for each row execute function public.protect_quote_fields();

-- Tell the Telegram function about new requests and paid orders. Never blocks the write.
create or replace function public.notify_telegram() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  perform net.http_post(
    url := 'https://mzmokhgslyvwckagkncn.supabase.co/functions/v1/telegram-notify',
    body := jsonb_build_object('type', tg_argv[0], 'id', new.id),
    headers := '{"Content-Type":"application/json"}'::jsonb
  );
  return new;
exception when others then
  return new;
end $$;
revoke execute on function public.notify_telegram() from public, anon, authenticated;
drop trigger if exists notify_new_request on public.style_requests;
create trigger notify_new_request after insert on public.style_requests
  for each row execute function public.notify_telegram('request');
drop trigger if exists notify_paid_order on public.orders;
create trigger notify_paid_order after update of payment_status on public.orders
  for each row when (new.payment_status = 'paid' and old.payment_status is distinct from 'paid')
  execute function public.notify_telegram('order');
