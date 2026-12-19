-- Applied to the live project on 2026-12-19.
alter table public.style_requests drop constraint if exists style_requests_quantity_check;
alter table public.style_requests
  add constraint style_requests_quantity_check check (quantity between 1 and 5000);

-- Reference links are rendered as hrefs in the admin; only web links are allowed.
alter table public.style_requests drop constraint if exists style_requests_image_link_check;
alter table public.style_requests
  add constraint style_requests_image_link_check check (image_link is null or image_link ~* '^https?://');

update storage.buckets
set file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif']
where id = 'style-requests';
