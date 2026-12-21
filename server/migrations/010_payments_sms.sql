create table if not exists mpesa_transactions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  phone text not null,
  amount numeric(12,2) not null,
  account_reference text not null default '',
  description text not null default '',
  checkout_request_id text,
  merchant_request_id text,
  status text not null default 'pending' check (status in ('pending','success','failed','cancelled')),
  result_code integer,
  result_desc text,
  mpesa_receipt text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mpesa_tx_school_idx on mpesa_transactions (school_id);
create index if not exists mpesa_tx_checkout_idx on mpesa_transactions (checkout_request_id);

create table if not exists sms_log (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references schools(id) on delete cascade,
  to_phone text not null,
  message text not null,
  status text not null default 'sent',
  provider_id text,
  created_at timestamptz not null default now()
);
create index if not exists sms_log_school_idx on sms_log (school_id);