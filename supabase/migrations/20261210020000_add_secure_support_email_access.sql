-- Secure, time-limited email return access for an existing support conversation.
-- Tokens are stored only as SHA-256 hashes. No anon/authenticated client can read them.
create table if not exists public.support_email_access_tokens (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  conversation_id uuid not null
    references public.support_conversations(id) on delete cascade,
  customer_id uuid not null
    references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists support_email_access_tokens_expiry_idx
  on public.support_email_access_tokens (expires_at)
  where consumed_at is null;

create table if not exists public.support_email_chat_sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  conversation_id uuid not null
    references public.support_conversations(id) on delete cascade,
  customer_id uuid not null
    references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists support_email_chat_sessions_expiry_idx
  on public.support_email_chat_sessions (expires_at)
  where revoked_at is null;

alter table public.support_email_access_tokens enable row level security;
alter table public.support_email_chat_sessions enable row level security;

revoke all privileges on table public.support_email_access_tokens
  from public, anon, authenticated;
revoke all privileges on table public.support_email_chat_sessions
  from public, anon, authenticated;

grant all privileges on table public.support_email_access_tokens to service_role;
grant all privileges on table public.support_email_chat_sessions to service_role;

comment on table public.support_email_access_tokens is
  'Expiring, hashed email-link capabilities issued only for a specific customer support conversation.';
comment on table public.support_email_chat_sessions is
  'Short-lived, revocable, hashed bearer sessions exchanged from support email access tokens. Service role only.';


-- Include the full visitor/admin message (up to the chat's 4,000-character limit)
-- in the matching transactional email, not just a short preview.
create or replace function public.tesla_queue_support_message_email()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_conversation public.support_conversations%rowtype;
  v_email text;
  v_name text;
  v_kind text;
begin
  select * into v_conversation
  from public.support_conversations
  where id = new.conversation_id;
  if not found then return new; end if;

  select coalesce(p.email, u.email),
         coalesce(p.display_name, u.raw_user_meta_data->>'name', 'there')
    into v_email, v_name
  from auth.users u
  left join public.customer_profiles p on p.id = u.id
  where u.id = v_conversation.customer_id;

  if v_email is null then v_email := v_conversation.visitor_email; end if;
  if new.sender_role = 'customer' then
    v_kind := 'support_received';
  elsif new.sender_role = 'management' then
    v_kind := 'support_reply';
  else
    return new;
  end if;

  perform public.queue_tesla_email(
    'support-message:' || new.id || ':' || new.sender_role,
    v_kind,
    v_email,
    v_name,
    v_conversation.customer_id,
    jsonb_build_object(
      'conversation_id', new.conversation_id,
      'message_id', new.id,
      'subject', v_conversation.subject,
      'message_preview', left(new.body, 240),
      'message_body', left(new.body, 4000)
    ),
    'transactional'
  );
  return new;
end;
$function$;
