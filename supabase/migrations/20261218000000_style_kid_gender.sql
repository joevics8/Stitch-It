-- Applied to the live project on 2026-12-19.
-- Kids styles are split into boys' and girls' styles on the homepage.
-- Separate column so the existing gender values/constraints stay untouched.
-- NULL = not yet tagged; untagged kids styles show under both until tagged.
alter table public.styles
  add column if not exists kid_gender text check (kid_gender in ('male', 'female'));
