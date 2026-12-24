-- A fee template per class, and percentage bursaries per learner.
create table if not exists fee_structures (
  school_id uuid not null references schools(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  items jsonb not null,
  updated_by uuid references users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (school_id, class_id)
);

create table if not exists bursaries (
  school_id uuid not null references schools(id) on delete cascade,
  learner_id uuid not null references learners(id) on delete cascade,
  percent integer not null check (percent between 1 and 100),
  note text not null default '' check (length(note) <= 200),
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (learner_id)
);
create index if not exists bursaries_school_idx on bursaries (school_id);
