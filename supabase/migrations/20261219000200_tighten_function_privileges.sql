-- Applied to the live project on 2026-12-19.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

revoke execute on function public.validate_coupon(text, numeric) from public, anon;
grant execute on function public.validate_coupon(text, numeric) to authenticated;

do $$
declare r record;
begin
  for r in
    select oid::regprocedure as f from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('set_updated_at', 'normalize_coupon_code')
  loop
    execute format('alter function %s set search_path = public', r.f);
  end loop;
end $$;
