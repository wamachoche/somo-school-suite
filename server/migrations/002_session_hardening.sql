-- Session idle tracking and a demo flag on schools.
-- expires_at stays the absolute limit (8 hours from sign-in).
-- last_seen_at gives an idle limit (30 minutes by default).
alter table sessions
  add column if not exists last_seen_at timestamptz not null default now();

create index if not exists sessions_user_idx on sessions (user_id);

-- A school can be marked as a demo workspace. Real schools keep false.
alter table schools
  add column if not exists is_demo boolean not null default false;
