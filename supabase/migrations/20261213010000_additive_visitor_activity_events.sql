-- Additive-only visitor activity event stream.
-- Existing visitor, click, notification, order, enquiry and customer tables are untouched.
create table if not exists public.visitor_activity_events (
  id bigint generated always as identity primary key,
  visitor_id text not null,
  event_type text not null check (event_type in (
    'page_view','navigation','shop_opened','category_viewed','product_viewed','cart_opened',
    'cart_item_added','cart_item_removed','cart_updated','checkout_started','checkout_details_submitted','order_submitted','order_confirmed','payment_proof_submitted',
    'vehicle_collection_viewed','vehicle_selected','vehicle_configuration_updated','vehicle_checkout_started',
    'vehicle_enquiry_started','vehicle_enquiry_submitted',
    'investment_started','investment_option_selected','investment_details_submitted','investment_enquiry_submitted',
    'enquiry_started','enquiry_submitted','account_signup','account_login','interaction'
  )),
  page text not null,
  label text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint visitor_activity_events_visitor_id_valid check (visitor_id ~ '^visitor_[0-9a-f-]{36}$'),
  constraint visitor_activity_events_page_valid check (length(page) between 1 and 120 and left(page,2) <> '//'),
  constraint visitor_activity_events_label_valid check (label is null or length(label) <= 160),
  constraint visitor_activity_events_metadata_size check (pg_column_size(metadata) <= 4096)
);
create index if not exists visitor_activity_events_created_at_idx
  on public.visitor_activity_events (created_at desc);
create index if not exists visitor_activity_events_visitor_created_idx
  on public.visitor_activity_events (visitor_id, created_at desc);
alter table public.visitor_activity_events enable row level security;
grant insert on public.visitor_activity_events to anon, authenticated;
grant select on public.visitor_activity_events to authenticated;
grant usage, select on sequence public.visitor_activity_events_id_seq to anon, authenticated;
drop policy if exists "Public can record visitor activity events" on public.visitor_activity_events;
create policy "Public can record visitor activity events"
  on public.visitor_activity_events for insert to anon, authenticated
  with check (
    visitor_id ~ '^visitor_[0-9a-f-]{36}$'
    and length(page) between 1 and 120
    and left(page,2) <> '//'
    and (label is null or length(label) <= 160)
    and pg_column_size(metadata) <= 4096
  );
drop policy if exists "Admins can read visitor activity events" on public.visitor_activity_events;
create policy "Admins can read visitor activity events"
  on public.visitor_activity_events for select to authenticated
  using (
    exists (
      select 1 from public.customer_profiles cp
      where cp.id = (select auth.uid()) and cp.is_admin = true
    )
  );
