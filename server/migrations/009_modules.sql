create table if not exists transport_routes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  vehicle text not null default '',
  driver text not null default '',
  capacity integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists transport_routes_school_idx on transport_routes (school_id);

create table if not exists boarding_houses (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  capacity integer not null default 0,
  warden text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists boarding_houses_school_idx on boarding_houses (school_id);

create table if not exists meals (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  meal_type text not null default 'lunch',
  served_on date not null default current_date,
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists meals_school_idx on meals (school_id);

create table if not exists medical_records (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  learner_id uuid references learners(id) on delete set null,
  condition text not null default '',
  medication text not null default '',
  notes text not null default '',
  recorded_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists medical_records_school_idx on medical_records (school_id);

create table if not exists discipline_cases (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  learner_id uuid references learners(id) on delete set null,
  incident text not null,
  action_taken text not null default '',
  recorded_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists discipline_cases_school_idx on discipline_cases (school_id);