-- Extra page access for one user, asked for by the user and decided by an
-- admin (or a head teacher for their own staff).
create table if not exists access_grants (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  area text not null check (area ~ '^[a-z]{3,20}$'),
  status text not null check (status in ('requested', 'granted', 'declined')),
  reason text not null default '' check (char_length(reason) <= 300),
  requested_at timestamptz not null default now(),
  decided_by uuid references users(id) on delete set null,
  decided_at timestamptz,
  unique (user_id, area)
);
create index if not exists access_grants_school_idx on access_grants (school_id, status);
