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
  'One-time, expiring, hashed capability tokens issued only for a specific customer support conversation.';
comment on table public.support_email_chat_sessions is
  'Short-lived, revocable, hashed bearer sessions exchanged from support email access tokens. Service role only.';
