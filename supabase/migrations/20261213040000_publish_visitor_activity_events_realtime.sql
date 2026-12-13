-- Make only the new visitor event stream available to the existing Realtime publication.
-- Existing publication members and existing business tables are unchanged.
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

-- Visitor events are append-only from public clients. Admin reads remain governed by RLS.
revoke update, delete, truncate, references, trigger
  on table public.visitor_activity_events from anon, authenticated;
grant insert, select on table public.visitor_activity_events to anon, authenticated;
grant usage, select on sequence public.visitor_activity_events_id_seq to anon, authenticated;
