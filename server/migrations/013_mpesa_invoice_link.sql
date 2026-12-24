-- Link an M-Pesa request to the invoice it pays, and remember which payment
-- row it created, so a verified payment is credited exactly once.
alter table mpesa_transactions
  add column if not exists invoice_id uuid references invoices(id) on delete set null,
  add column if not exists applied_payment_id uuid references payments(id) on delete set null;
create index if not exists mpesa_tx_invoice_idx on mpesa_transactions (invoice_id);
