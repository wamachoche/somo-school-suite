-- Named exams in a term (opener, mid-term, end-term) with a weight each.
-- The term mark in assessments is the weighted average of the exam marks
-- entered so far, so reports and analytics keep reading one term mark.
create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  term_id uuid not null references terms(id) on delete cascade,
  name text not null,
  weight integer not null check (weight between 1 and 100),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (term_id, name)
);
create index if not exists exams_school_term_idx on exams (school_id, term_id);

create table if not exists exam_marks (
  exam_id uuid not null references exams(id) on delete cascade,
  learner_id uuid not null references learners(id) on delete cascade,
  subject_id uuid not null references subjects(id) on delete cascade,
  pct integer not null check (pct between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (exam_id, learner_id, subject_id)
);
create index if not exists exam_marks_learner_idx on exam_marks (learner_id, subject_id);
