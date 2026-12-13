-- Narrow repair of the two existing visitor push functions and their alert trigger.
-- Preserve all notification rows, existing triggers unrelated to visitor push, and all business data.
do $migration$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'public.notify_admins_of_visitor_activity_event()'::regprocedure
  ) into v_definition;

  if position('select distinct on (s.endpoint)' in v_definition) = 0
     or position('order by s.user_id, s.updated_at desc nulls last, s.created_at desc' in v_definition) = 0 then
    raise exception 'Visitor activity push function differs from the expected pre-repair definition; aborting without changes.';
  end if;

  v_definition := replace(
    v_definition,
    'order by s.user_id, s.updated_at desc nulls last, s.created_at desc',
    'order by s.endpoint, s.updated_at desc nulls last, s.created_at desc'
  );
  execute v_definition;

  select pg_get_functiondef(
    'public.push_admin_security_and_visitor_alerts()'::regprocedure
  ) into v_definition;

  if position('select distinct on (s.user_id)' in v_definition) = 0
     or position('order by s.user_id,s.updated_at desc nulls last,s.created_at desc' in v_definition) = 0 then
    raise exception 'Admin visitor push function differs from the expected pre-repair definition; aborting without changes.';
  end if;

  v_definition := replace(
    v_definition,
    'select distinct on (s.user_id)',
    'select distinct on (s.endpoint)'
  );
  v_definition := replace(
    v_definition,
    'order by s.user_id,s.updated_at desc nulls last,s.created_at desc',
    'order by s.endpoint,s.updated_at desc nulls last,s.created_at desc'
  );
  v_definition := replace(
    v_definition,
    'when new.type=''returning_visitor'' then ''Returning website visit''
    else ''New website visit''',
    'when new.type=''returning_visitor'' then ''Returning website visit''
    when new.type=''visitor_page_view'' then ''Visitor opened another page''
    else ''New website visit'''
  );

  if position('Visitor opened another page' in v_definition) = 0 then
    raise exception 'Could not safely add visitor page-view push title; aborting.';
  end if;
  execute v_definition;
end
$migration$;

drop trigger if exists trg_push_admin_security_visitor_alerts on public.admin_notifications;
create trigger trg_push_admin_security_visitor_alerts
after insert on public.admin_notifications
for each row
when (new.type = any (array['new_visitor','returning_visitor','visitor_page_view','admin_login']))
execute function public.push_admin_security_and_visitor_alerts();