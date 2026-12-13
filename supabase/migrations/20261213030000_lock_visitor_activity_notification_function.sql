-- Trigger-only function: do not expose it as a callable PostgREST RPC.
revoke all on function public.notify_admins_of_visitor_activity_event() from public, anon, authenticated;
