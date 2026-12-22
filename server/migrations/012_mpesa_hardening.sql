-- M-Pesa safety. A receipt number can settle only one transaction, and a
-- checkout request id names only one transaction. If old rows already break
-- either rule, the index is skipped with a notice so start-up never fails.
alter table mpesa_transactions add column if not exists verified_at timestamptz;

do $$
begin
  create unique index if not exists mpesa_tx_receipt_unique_idx
    on mpesa_transactions (mpesa_receipt) where mpesa_receipt is not null;
exception when unique_violation then
  raise notice 'Duplicate M-Pesa receipts exist; the unique receipt index was skipped.';
end $$;

do $$
begin
  create unique index if not exists mpesa_tx_checkout_unique_idx
    on mpesa_transactions (checkout_request_id) where checkout_request_id is not null;
exception when unique_violation then
  raise notice 'Duplicate checkout request ids exist; the unique index was skipped.';
end $$;
