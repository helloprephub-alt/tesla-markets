alter table public.customer_reviews
  add column if not exists import_status text not null default 'Success'
  check (import_status in ('Success','Failed'));
