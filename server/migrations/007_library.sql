create table if not exists books (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  title text not null,
  author text not null default '',
  isbn text,
  copies integer not null default 1 check (copies >= 0),
  available integer not null default 1 check (available >= 0),
  created_at timestamptz not null default now()
);
create index if not exists books_school_idx on books (school_id);

create table if not exists book_loans (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  book_id uuid not null references books(id) on delete cascade,
  learner_id uuid references learners(id) on delete set null,
  user_id uuid references users(id) on delete set null,
  borrowed_on date not null default current_date,
  due_on date,
  returned_on date,
  created_at timestamptz not null default now()
);
create index if not exists book_loans_school_idx on book_loans (school_id);
create index if not exists book_loans_book_idx on book_loans (book_id);