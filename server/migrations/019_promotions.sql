-- A year-end promotion moves whole classes up at once. Each batch and every
-- learner it moved is kept, so a mistake can be undone.
create table if not exists promotions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  label text not null default '',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references users(id) on delete set null
);
create index if not exists promotions_school_idx on promotions (school_id, created_at desc);

create table if not exists promotion_moves (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references promotions(id) on delete cascade,
  learner_id uuid not null references learners(id) on delete cascade,
  from_class_id uuid not null references classes(id),
  to_class_id uuid references classes(id),
  was_active boolean not null,
  now_active boolean not null
);
create index if not exists promotion_moves_promotion_idx on promotion_moves (promotion_id);
create index if not exists promotion_moves_learner_idx on promotion_moves (learner_id);
