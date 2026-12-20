-- Applied to the live project on 2026-12-20.
alter table public.styles drop constraint if exists styles_category_check;
alter table public.styles
  add constraint styles_category_check
  check (category in ('native', 'asoebi', 'wedding', 'corporate', 'school', 'jersey', 'party', 'church', 'casual'));
