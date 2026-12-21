-- Staff records. A staff row may link to a user account, or stand alone.
create table if not exists staff (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  employee_no text not null,
  name text not null,
  department text not null default '',
  position text not null default '',
  phone text not null default '',
  email text not null default '',
  joined date,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  unique (school_id, employee_no)
);
create index if not exists staff_school_idx on staff (school_id);

-- Student daily attendance. One row per learner per date.
create table if not exists student_attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  learner_id uuid not null references learners(id) on delete cascade,
  on_date date not null,
  status text not null check (status in ('present', 'absent', 'late', 'excused')),
  note text not null default '',
  recorded_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique (learner_id, on_date)
);
create index if not exists student_attendance_school_date_idx on student_attendance (school_id, on_date);

-- Staff daily attendance.
create table if not exists staff_attendance (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  on_date date not null,
  check_in time,
  check_out time,
  status text not null default 'present' check (status in ('present', 'absent', 'late', 'leave')),
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, on_date)
);
create index if not exists staff_attendance_school_date_idx on staff_attendance (school_id, on_date);