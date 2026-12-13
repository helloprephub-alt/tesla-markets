-- Add only the new visitor activity stream to the existing Realtime publication.
-- Existing publication members and business tables remain unchanged.
do $migration$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'visitor_activity_events'
  ) then
    alter publication supabase_realtime
      add table public.visitor_activity_events;
  end if;
end
$migration$;
