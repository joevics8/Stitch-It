alter table public.styles add column if not exists slug text;
alter table public.products add column if not exists slug text;
create unique index if not exists styles_slug_key on public.styles (slug);
create unique index if not exists products_slug_key on public.products (slug);

-- Set once from the name; renaming keeps the old URL so shared links don't break.
create or replace function public.set_slug() returns trigger
language plpgsql set search_path to 'public' as $$
declare base text; candidate text; n int := 1; taken boolean;
begin
  if coalesce(new.slug, '') <> '' then return new; end if;
  base := coalesce(nullif(trim(both '-' from left(regexp_replace(lower(new.name), '[^a-z0-9]+', '-', 'g'), 60)), ''), 'item');
  candidate := base;
  loop
    execute format('select exists(select 1 from public.%I where slug = $1 and id <> $2)', tg_table_name)
      into taken using candidate, new.id;
    exit when not taken;
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  new.slug := candidate;
  return new;
end $$;

drop trigger if exists set_styles_slug on public.styles;
create trigger set_styles_slug before insert or update on public.styles for each row execute function public.set_slug();
drop trigger if exists set_products_slug on public.products;
create trigger set_products_slug before insert or update on public.products for each row execute function public.set_slug();

-- Fill existing rows.
do $$
declare r record;
begin
  for r in select id from public.styles where slug is null order by created_at loop
    update public.styles set slug = null where id = r.id;
  end loop;
  for r in select id from public.products where slug is null order by created_at loop
    update public.products set slug = null where id = r.id;
  end loop;
end $$;
