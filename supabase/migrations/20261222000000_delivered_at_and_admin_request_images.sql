-- When an order was delivered, so the 24-hour return window can be checked.
alter table public.orders add column if not exists delivered_at timestamptz;

create or replace function public.set_delivered_at()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.status = 'delivered' then
    if old.status is distinct from 'delivered' then
      new.delivered_at = now();
    end if;
  else
    new.delivered_at = null;
  end if;
  return new;
end;
$$;

drop trigger if exists set_orders_delivered_at on public.orders;
create trigger set_orders_delivered_at before update on public.orders
  for each row execute function public.set_delivered_at();

-- Admins need to read customers' reference photos to create short-lived links to them.
drop policy if exists "Admins can view style request images" on storage.objects;
create policy "Admins can view style request images" on storage.objects
  for select using (bucket_id = 'style-requests' and public.is_admin());
