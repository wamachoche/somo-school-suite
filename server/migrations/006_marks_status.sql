-- Approval status for the examinations workflow.
alter table assessments
  add column if not exists status text not null default 'draft'
    check (status in ('draft', 'submitted', 'approved')),
  add column if not exists approved_by uuid references users(id),
  add column if not exists approved_at timestamptz;