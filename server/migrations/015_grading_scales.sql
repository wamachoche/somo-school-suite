-- A school's own minimum mark for each grade, one row per curriculum.
create table if not exists grading_scales (
  school_id uuid not null references schools(id) on delete cascade,
  curriculum text not null check (curriculum in ('CBE', '8-4-4')),
  mins jsonb not null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (school_id, curriculum)
);
