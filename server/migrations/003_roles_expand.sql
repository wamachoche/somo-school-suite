-- Expand the user roles from the original four to the eleven Somo roles.
-- The original four stay valid, so old accounts and tests keep working.

alter table users drop constraint if exists users_role_check;
alter table users
  add constraint users_role_check
  check (role in (
    'super_admin', 'school_admin', 'admin',
    'head_teacher', 'deputy_principal', 'teacher',
    'accountant', 'registrar', 'librarian', 'support_staff',
    'parent', 'student'
  ));

-- A school admin is the default owner of a school. Mark the registering user
-- as school_admin as well as admin is not needed; 'admin' stays the canonical
-- school administrator for backwards compatibility. No data change.