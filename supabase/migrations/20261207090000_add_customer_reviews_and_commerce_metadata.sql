-- Customer reviews and truthful product-commerce metadata.
-- Additive migration for moderated reviews and product commerce metadata.

create table if not exists public.customer_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  product_name text not null,
  customer_id uuid references auth.users(id) on delete set null,
  customer_name text not null check (length(trim(customer_name)) between 1 and 120),
  order_reference text,
  rating smallint not null check (rating between 1 and 5),
  review_text text not null check (length(trim(review_text)) between 10 and 3000),
  review_date date not null default current_date,
  purchase_date date,
  verified_purchase boolean not null default false,
  status text not null default 'pending' check (status in ('pending','published','rejected')),
  source text not null default 'website' check (source in ('website','physical_record','admin_import')),
  moderation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_reviews_public_product_idx
  on public.customer_reviews (product_id, review_date desc, created_at desc)
  where status = 'published';
create index if not exists customer_reviews_customer_idx
  on public.customer_reviews (customer_id, created_at desc);

alter table public.customer_reviews enable row level security;
revoke all on public.customer_reviews from anon, authenticated;
grant select on public.customer_reviews to anon, authenticated;
grant insert on public.customer_reviews to authenticated;
grant update, delete on public.customer_reviews to authenticated;

drop policy if exists "Public can read published product reviews" on public.customer_reviews;
drop policy if exists "Admins manage customer reviews" on public.customer_reviews;
drop policy if exists "Admins can read all customer reviews" on public.customer_reviews;
drop policy if exists "Admins can import customer reviews" on public.customer_reviews;
drop policy if exists "Customers can submit pending reviews" on public.customer_reviews;
drop policy if exists "Review readers can see published and admin-visible reviews" on public.customer_reviews;
create policy "Review readers can see published and admin-visible reviews"
on public.customer_reviews for select to anon, authenticated
using (
  status = 'published'
  or exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true)
);

drop policy if exists "Customers and admins can submit reviews" on public.customer_reviews;
create policy "Customers and admins can submit reviews"
on public.customer_reviews for insert to authenticated
with check (
  (
    customer_id = (select auth.uid())
    and status = 'pending'
    and verified_purchase = false
    and source = 'website'
    and length(trim(customer_name)) between 1 and 120
    and length(trim(review_text)) between 10 and 3000
  )
  or
  (
    exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true)
    and source in ('physical_record','admin_import')
    and (verified_purchase = false or order_reference is not null)
  )
);

drop policy if exists "Admins update customer reviews" on public.customer_reviews;
create policy "Admins update customer reviews"
on public.customer_reviews for update to authenticated
using (exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true))
with check (exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true));

drop policy if exists "Admins delete customer reviews" on public.customer_reviews;
create policy "Admins delete customer reviews"
on public.customer_reviews for delete to authenticated
using (exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true));

-- Shipping/returns/availability must be supplied from real operating policies.
-- Nullable fields intentionally prevent invented promises entering Google markup.
create table if not exists public.product_commerce_metadata (
  product_id text primary key,
  availability text check (availability is null or availability in (
    'https://schema.org/InStock',
    'https://schema.org/OutOfStock',
    'https://schema.org/PreOrder',
    'https://schema.org/BackOrder',
    'https://schema.org/Discontinued'
  )),
  shipping_rate numeric(12,2) check (shipping_rate is null or shipping_rate >= 0),
  shipping_currency char(3),
  shipping_country char(2),
  return_country char(2),
  handling_min_days integer check (handling_min_days is null or handling_min_days >= 0),
  handling_max_days integer check (handling_max_days is null or handling_max_days >= 0),
  transit_min_days integer check (transit_min_days is null or transit_min_days >= 0),
  transit_max_days integer check (transit_max_days is null or transit_max_days >= 0),
  return_policy_category text,
  merchant_return_days integer check (merchant_return_days is null or merchant_return_days >= 0),
  return_method text,
  return_fees text,
  brand_name text,
  sku text,
  gtin text,
  mpn text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id),
  check (handling_min_days is null or handling_max_days is null or handling_min_days <= handling_max_days),
  check (transit_min_days is null or transit_max_days is null or transit_min_days <= transit_max_days),
  check (shipping_currency is null or shipping_currency ~ '^[A-Z]{3}$'),
  check (shipping_country is null or shipping_country ~ '^[A-Z]{2}
);

alter table public.product_commerce_metadata enable row level security;
revoke all on public.product_commerce_metadata from anon, authenticated;
grant select on public.product_commerce_metadata to anon, authenticated;
grant insert, update, delete on public.product_commerce_metadata to authenticated;

drop policy if exists "Public can read product commerce metadata" on public.product_commerce_metadata;
create policy "Public can read product commerce metadata"
on public.product_commerce_metadata for select to anon, authenticated
using (true);

drop policy if exists "Admins manage product commerce metadata" on public.product_commerce_metadata;
drop policy if exists "Admins insert product commerce metadata" on public.product_commerce_metadata;
drop policy if exists "Admins update product commerce metadata" on public.product_commerce_metadata;
drop policy if exists "Admins delete product commerce metadata" on public.product_commerce_metadata;
create policy "Admins insert product commerce metadata"
on public.product_commerce_metadata for insert to authenticated
with check (exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true));
create policy "Admins update product commerce metadata"
on public.product_commerce_metadata for update to authenticated
using (exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true))
with check (exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true));
create policy "Admins delete product commerce metadata"
on public.product_commerce_metadata for delete to authenticated
using (exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true));

create or replace function public.set_customer_review_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.set_customer_review_updated_at() from public, anon, authenticated;
drop trigger if exists customer_reviews_updated_at on public.customer_reviews;
create trigger customer_reviews_updated_at
before update on public.customer_reviews
for each row execute function public.set_customer_review_updated_at();

-- A database aggregate avoids truncating averages when a product has thousands of reviews.
create or replace view public.product_review_summaries
with (security_invoker = true) as
select product_id, count(*)::bigint as review_count, round(avg(rating)::numeric, 2) as rating_value
from public.customer_reviews
where status = 'published'
group by product_id;
revoke all on public.product_review_summaries from public;
grant select on public.product_review_summaries to anon, authenticated;
),
  check (return_country is null or return_country ~ '^[A-Z]{2}
);

alter table public.product_commerce_metadata enable row level security;
revoke all on public.product_commerce_metadata from anon, authenticated;
grant select on public.product_commerce_metadata to anon, authenticated;
grant insert, update, delete on public.product_commerce_metadata to authenticated;

drop policy if exists "Public can read product commerce metadata" on public.product_commerce_metadata;
create policy "Public can read product commerce metadata"
on public.product_commerce_metadata for select to anon, authenticated
using (true);

drop policy if exists "Admins manage product commerce metadata" on public.product_commerce_metadata;
create policy "Admins manage product commerce metadata"
on public.product_commerce_metadata for all to authenticated
using (exists (
  select 1 from public.customer_profiles p
  where p.id = (select auth.uid()) and p.is_admin = true
))
with check (exists (
  select 1 from public.customer_profiles p
  where p.id = (select auth.uid()) and p.is_admin = true
));

create or replace function public.set_customer_review_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.set_customer_review_updated_at() from public, anon, authenticated;
drop trigger if exists customer_reviews_updated_at on public.customer_reviews;
create trigger customer_reviews_updated_at
before update on public.customer_reviews
for each row execute function public.set_customer_review_updated_at();

-- A database aggregate avoids truncating averages when a product has thousands of reviews.
create or replace view public.product_review_summaries
with (security_invoker = true) as
select product_id, count(*)::bigint as review_count, round(avg(rating)::numeric, 2) as rating_value
from public.customer_reviews
where status = 'published'
group by product_id;
revoke all on public.product_review_summaries from public;
grant select on public.product_review_summaries to anon, authenticated;
)
);

alter table public.product_commerce_metadata enable row level security;
revoke all on public.product_commerce_metadata from anon, authenticated;
grant select on public.product_commerce_metadata to anon, authenticated;
grant insert, update, delete on public.product_commerce_metadata to authenticated;

drop policy if exists "Public can read product commerce metadata" on public.product_commerce_metadata;
create policy "Public can read product commerce metadata"
on public.product_commerce_metadata for select to anon, authenticated
using (true);

drop policy if exists "Admins manage product commerce metadata" on public.product_commerce_metadata;
create policy "Admins manage product commerce metadata"
on public.product_commerce_metadata for all to authenticated
using (exists (
  select 1 from public.customer_profiles p
  where p.id = (select auth.uid()) and p.is_admin = true
))
with check (exists (
  select 1 from public.customer_profiles p
  where p.id = (select auth.uid()) and p.is_admin = true
));

create or replace function public.set_customer_review_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.set_customer_review_updated_at() from public, anon, authenticated;
drop trigger if exists customer_reviews_updated_at on public.customer_reviews;
create trigger customer_reviews_updated_at
before update on public.customer_reviews
for each row execute function public.set_customer_review_updated_at();

-- A database aggregate avoids truncating averages when a product has thousands of reviews.
create or replace view public.product_review_summaries
with (security_invoker = true) as
select product_id, count(*)::bigint as review_count, round(avg(rating)::numeric, 2) as rating_value
from public.customer_reviews
where status = 'published'
group by product_id;
revoke all on public.product_review_summaries from public;
grant select on public.product_review_summaries to anon, authenticated;

-- Admins must be able to read pending reviews; UPDATE also requires a SELECT policy.
drop policy if exists "Admins can read all customer reviews" on public.customer_reviews;
create policy "Admins can read all customer reviews"
on public.customer_reviews for select to authenticated
using (exists (
  select 1 from public.customer_profiles p
  where p.id = (select auth.uid()) and p.is_admin = true
));

drop policy if exists "Admins can import customer reviews" on public.customer_reviews;
create policy "Admins can import customer reviews"
on public.customer_reviews for insert to authenticated
with check (
  exists (select 1 from public.customer_profiles p where p.id = (select auth.uid()) and p.is_admin = true)
  and source in ('physical_record','admin_import')
  and (verified_purchase = false or order_reference is not null)
);
