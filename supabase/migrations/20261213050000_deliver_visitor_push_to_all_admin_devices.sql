-- The visitor-alert function must fan out to every active device for an admin.
-- Keep the change isolated to the new visitor activity notification function.
do $migration$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'public.notify_admins_of_visitor_activity_event()'::regprocedure
  ) into v_definition;

  if position('select distinct on (s.user_id)' in v_definition) = 0 then
    raise exception 'Expected visitor push subscription selector was not found; refusing to alter an unexpected function definition.';
  end if;

  v_definition := replace(
    v_definition,
    'select distinct on (s.user_id)',
    'select distinct on (s.endpoint)'
  );

  execute v_definition;
end
$migration$;

-- Preserve trigger-only execution after replacing the function definition.
revoke all on function public.notify_admins_of_visitor_activity_event()
  from public, anon, authenticated;
