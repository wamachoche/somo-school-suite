create table if not exists inventory_items (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  name text not null,
  category text not null default '',
  quantity integer not null default 0 check (quantity >= 0),
  unit text not null default 'pcs',
  reorder_level integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists inventory_items_school_idx on inventory_items (school_id);

create table if not exists inventory_moves (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  item_id uuid not null references inventory_items(id) on delete cascade,
  quantity integer not null,
  type text not null check (type in ('in', 'out')),
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists inventory_moves_item_idx on inventory_moves (item_id);