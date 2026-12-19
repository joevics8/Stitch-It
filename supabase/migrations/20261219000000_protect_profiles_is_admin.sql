-- Applied to the live project on 2026-12-19.
-- Users may edit their own profile details, but never the is_admin flag.
-- Column-level privileges are enforced regardless of RLS policy wording.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, avatar_url, phone, updated_at) on public.profiles to authenticated;

revoke insert on public.profiles from anon, authenticated;
grant insert (id, full_name, avatar_url, phone) on public.profiles to authenticated;

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
