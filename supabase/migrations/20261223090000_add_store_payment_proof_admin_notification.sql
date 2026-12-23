-- Additive administrator alert for customer payment-proof submissions.
-- This migration does not modify checkout, order status transitions, proof storage,
-- approval/rejection behaviour, or existing notification triggers.

create or replace function public.notify_admins_of_store_payment_proof_submission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.store_orders%rowtype;
  v_customer text;
  v_method text;
  v_amount text;
begin
  select * into v_order from public.store_orders where id = new.order_id;
  if not found then return new; end if;

  v_customer := coalesce(nullif(v_order.customer_name, ''), 'Customer');
  v_method := replace(coalesce(nullif(new.payment_method, ''), 'payment method'), '_', ' ');
  v_amount := coalesce(v_order.currency, 'USD') || ' ' ||
              to_char(coalesce(v_order.subtotal, 0), 'FM999,999,990.00');

  insert into public.admin_notifications
    (type, title, body, entity_type, entity_id, is_read, created_at)
  values
    ('payment_proof_submitted',
     'Gift-card payment proof submitted',
     left('Order ' || coalesce(nullif(v_order.order_reference, ''), v_order.id::text) ||
          ' · ' || v_customer || ' · ' || v_method || ' · ' || v_amount ||
          ' · Pending review. Open the order to inspect the submitted proof image and approve or reject it.', 1200),
     'store_order', v_order.id::text, false, now());

  return new;
end;
$$;

drop trigger if exists trg_admin_notification_payment_proof_submitted
  on public.store_payment_submissions;

create trigger trg_admin_notification_payment_proof_submitted
after insert on public.store_payment_submissions
for each row
when (new.status = 'pending')
execute function public.notify_admins_of_store_payment_proof_submission();
