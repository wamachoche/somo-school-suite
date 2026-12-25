-- One saved timetable per class per school. class_key is the class id the
-- app uses (for example g7); the grid is a day-by-period table of cells.
create table if not exists timetables (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  class_key text not null check (class_key ~ '^[a-z0-9-]{1,20}$'),
  grid jsonb not null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (school_id, class_key)
);
