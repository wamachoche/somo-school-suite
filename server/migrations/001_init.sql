-- Somo backend, first schema.
-- Money is stored as whole Ksh in integer columns. Never a float.

create table if not exists schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  county text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  email text not null,
  password_hash text not null,
  role text not null check (role in ('admin', 'teacher', 'student', 'parent')),
  name text not null default '',
  status text not null default 'active' check (status in ('active', 'disabled')),
  learner_id uuid,
  failed_logins integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
-- One account per email address, in any letter case.
create unique index if not exists users_email_lower_idx on users (lower(email));

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists sessions_expires_idx on sessions (expires_at);

create table if not exists classes (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  level text not null default '',
  curriculum text not null check (curriculum in ('CBE', '8-4-4')),
  unique (school_id, name)
);

create table if not exists subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  name text not null,
  is_extra boolean not null default false,
  unique (class_id, name)
);

create table if not exists terms (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  label text not null check (label in ('Term 1', 'Term 2', 'Term 3')),
  year integer not null,
  starts_on date,
  ends_on date,
  is_current boolean not null default false,
  unique (school_id, year, label)
);
-- Only one current term per school.
create unique index if not exists terms_one_current_idx on terms (school_id) where is_current;

create table if not exists learners (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  adm text not null,
  name text not null,
  class_id uuid not null references classes(id),
  gender text not null default 'F' check (gender in ('F', 'M')),
  guardian_name text not null default '',
  guardian_phone text not null default '',
  joined integer not null,
  active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (school_id, adm)
);
create index if not exists learners_class_idx on learners (school_id, class_id);

alter table users
  add constraint users_learner_fk
  foreign key (learner_id) references learners(id) on delete set null;

create table if not exists guardians (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  user_id uuid not null unique references users(id) on delete cascade,
  phone text not null default ''
);

create table if not exists guardian_learners (
  guardian_id uuid not null references guardians(id) on delete cascade,
  learner_id uuid not null references learners(id) on delete cascade,
  primary key (guardian_id, learner_id)
);

-- What a teacher may teach: a class, and one subject or '*' for the whole class.
create table if not exists staff_classes (
  user_id uuid not null references users(id) on delete cascade,
  class_id uuid not null references classes(id) on delete cascade,
  subject text not null default '*',
  primary key (user_id, class_id, subject)
);

create table if not exists assessments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  learner_id uuid not null references learners(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  term_id uuid not null references terms(id) on delete cascade,
  pct integer check (pct is null or (pct >= 0 and pct <= 100)),
  updated_at timestamptz not null default now(),
  unique (learner_id, subject_id, term_id)
);
create index if not exists assessments_learner_term_idx on assessments (learner_id, term_id);

create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  learner_id uuid not null references learners(id) on delete cascade,
  term_id uuid not null references terms(id),
  total integer not null check (total >= 0),
  created_at timestamptz not null default now(),
  unique (learner_id, term_id)
);

create table if not exists invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  description text not null,
  amount integer not null check (amount >= 0)
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  amount integer not null check (amount > 0),
  method text not null default 'Cash',
  reference text,
  paid_on date not null default current_date,
  recorded_by uuid references users(id),
  reverses_id uuid references payments(id),
  created_at timestamptz not null default now()
);
create index if not exists payments_invoice_idx on payments (invoice_id);
-- A receipt number can only be used once in a school, in any letter case.
create unique index if not exists payments_reference_idx
  on payments (school_id, upper(reference))
  where reference is not null;

create table if not exists announcements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  title text not null,
  body text not null default '',
  audience text not null default 'All'
    check (audience in ('All', 'Learners & Parents', 'Parents')),
  posted_by uuid references users(id),
  posted_at timestamptz not null default now()
);

create table if not exists audit_log (
  id bigserial primary key,
  school_id uuid not null,
  actor_id uuid,
  action text not null,
  table_name text not null,
  row_id text,
  before jsonb,
  after jsonb,
  at timestamptz not null default now(),
  ip text
);
create index if not exists audit_log_school_at_idx on audit_log (school_id, at desc);

-- The audit log is append only. Nobody may edit or delete a row, even by hand.
create or replace function audit_log_append_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'The audit log is append only.';
end;
$$;

drop trigger if exists audit_log_no_change on audit_log;
create trigger audit_log_no_change
  before update or delete on audit_log
  for each row execute function audit_log_append_only();
