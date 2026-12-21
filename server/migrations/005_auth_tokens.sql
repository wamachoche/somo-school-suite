-- Tokens for password reset links and staff invite links.
-- Only a SHA-256 of the token is stored, so a copy of the database
-- cannot be used to sign in or accept an invite.
create table if not exists auth_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  purpose text not null check (purpose in ('password_reset', 'invite')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists auth_tokens_user_idx on auth_tokens (user_id);
create index if not exists auth_tokens_expires_idx on auth_tokens (expires_at);