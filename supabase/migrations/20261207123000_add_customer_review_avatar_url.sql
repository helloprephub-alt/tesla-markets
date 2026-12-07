-- Optional customer profile photo URL for approved review display.
-- The existing admin-only UPDATE policy controls who may attach or change this URL.
alter table public.customer_reviews add column if not exists customer_avatar_url text; alter table public.customer_reviews drop constraint if exists customer_reviews_customer_avatar_url_check; alter table public.customer_reviews add constraint customer_reviews_customer_avatar_url_check check (customer_avatar_url is null or (length(customer_avatar_url) <= 2048 and customer_avatar_url ~ '^https://'));
