-- Visitor Intelligence: additive metadata only; existing visit and presence rows are preserved.
alter table public.site_presence
  add column if not exists country_code text,
  add column if not exists country_name text,
  add column if not exists device_type text,
  add column if not exists browser_name text,
  add column if not exists os_name text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists is_visible boolean not null default true,
  add column if not exists location_source text,
  add column if not exists started_at timestamptz not null default now();

alter table public.site_visits
  add column if not exists country_code text,
  add column if not exists country_name text,
  add column if not exists device_type text,
  add column if not exists browser_name text,
  add column if not exists os_name text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists landing_path text,
  add column if not exists is_visible boolean not null default true,
  add column if not exists location_source text;

create index if not exists site_presence_last_seen_at_idx on public.site_presence (last_seen_at desc);
create index if not exists site_visits_created_at_country_idx on public.site_visits (created_at desc, country_code);
