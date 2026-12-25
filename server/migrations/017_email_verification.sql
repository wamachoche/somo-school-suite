-- Email verification. Every existing account counts as verified (the default
-- fills in the time of this migration), so nobody is locked out. A new school
-- admin starts unverified only when the server can send email.
alter table users add column if not exists email_verified_at timestamptz default now();

alter table auth_tokens drop constraint if exists auth_tokens_purpose_check;
alter table auth_tokens add constraint auth_tokens_purpose_check
  check (purpose in ('password_reset', 'invite', 'email_verify'));
