# Somo School Suite — backend plan

Date: 19 December 2026
Status: plan only. No backend code was written.

This plan answers section 4.2 and section 8 of [AUDIT.md](AUDIT.md): real
sign-in with hashed passwords, role checks on the server, and one school
database that all users share.

## 1. The gap in one page

The app today has no server. `src/lib/store.jsx` keeps everything in the
browser. That causes four hard limits:

1. **Any password opens the app.** There is no account table, so nothing can be
   checked against a hash.
2. **Role checks are client only.** `RequireRole` in `src/App.jsx` reads
   `PERMISSIONS` from `src/lib/rules.js` in the browser. A user can bypass it.
3. **There is no shared record.** Two browsers hold two separate schools. A
   teacher's mark never reaches the admin's screen.
4. **Nothing is audited.** A local log is under the user's control, so it is
   not evidence.

All four need the same thing: a server that owns the data and decides who may
change it.

## 2. Target shape

```
Browser (React, same pages)
   |  fetch, credentials: 'include'
   v
API (Node 20 + Fastify)  --- Argon2id
   |                          session cookie
   v
Postgres (one database, school_id on every row)
```

Three rules hold the design together:

- **The server is the only writer.** The browser sends a request. The server
  checks the session, checks the role, validates with the same rules module,
  writes one transaction, and returns the new row.
- **The browser holds no records.** It caches what it fetched for the current
  screen. `localStorage` is used only for small UI state, such as the last page.
- **One database, many schools.** Every table has `school_id`. Every query
  filters on it. A request may only touch the caller's school.

The current deploy is a static worker (`deploy/worker.js`). It cannot run Node.
So the API and the Postgres database need a host that runs a process. Options:

| Option | Fit | Note |
|---|---|---|
| Render or Railway: Node service + managed Postgres | Good. Simple, one dashboard, backups. | Pick one and stay with it. Prices change, so check the current price page. |
| Fly.io: machine + Postgres | Good for Kenya latency (Johannesburg region). | More setup work. |
| Convex | Fast to start. Functions and data in one place. | New model to learn. Auth is an add-on. |
| Stay static + Supabase | Works. Postgres with row-level security. | RLS adds a second place for permission rules. |

**Recommendation:** Node + Fastify + Postgres on one host, in the nearest
region. It keeps the permission rules in one language, JavaScript, and the
existing `src/lib/rules.js` can be imported by the server with no change.

## 3. Data model

Money is stored as whole Ksh in an `integer` column. Never a float.

| Table | Key columns | Constraints and notes |
|---|---|---|
| `schools` | `id`, `name`, `code`, `county`, `term`, `created_at` | `code` unique. |
| `users` | `id`, `school_id`, `email`, `password_hash`, `role`, `name`, `status`, `failed_logins`, `locked_until` | `lower(email)` unique. `role` is one of the four in `ROLES`. |
| `sessions` | `id`, `user_id`, `token_hash`, `expires_at`, `created_at`, `ip`, `user_agent` | Store a SHA-256 of the token, never the token. |
| `classes` | `id`, `school_id`, `name`, `curriculum` | Seeded from `src/lib/seed.js`. |
| `subjects` | `id`, `school_id`, `class_id`, `name`, `is_extra` | Replaces `extraAreas`. |
| `learners` | `id`, `school_id`, `adm`, `name`, `class_id`, `gender`, `guardian_name`, `guardian_phone`, `joined`, `active`, `deleted_at` | `(school_id, adm)` unique. Delete is soft. |
| `guardians` | `id`, `school_id`, `user_id`, `phone` | Links a parent account to the school. |
| `guardian_learners` | `guardian_id`, `learner_id` | Many children per parent. Fixes the parent limit in the audit. |
| `staff_classes` | `user_id`, `class_id` | A teacher may only touch their classes. |
| `terms` | `id`, `school_id`, `label`, `year`, `starts_on`, `ends_on` | Removes the hard-coded term. |
| `assessments` | `id`, `school_id`, `learner_id`, `subject_id`, `term_id`, `pct` | `(learner_id, subject_id, term_id)` unique. `pct` is `0..100` or `NULL`. |
| `invoices` | `id`, `school_id`, `learner_id`, `term_id`, `total` | One per learner per term. |
| `invoice_items` | `id`, `invoice_id`, `description`, `amount` | `sum(items) = invoices.total`, checked in the same transaction. |
| `payments` | `id`, `school_id`, `invoice_id`, `amount`, `method`, `reference`, `paid_on`, `recorded_by`, `reverses_id` | `(school_id, reference)` unique when reference is not null. |
| `announcements` | `id`, `school_id`, `title`, `body`, `audience`, `posted_by`, `posted_at` | |
| `audit_log` | `id`, `school_id`, `actor_id`, `action`, `table`, `row_id`, `before`, `after`, `at`, `ip` | Append only. No update or delete grant. |

Indexes: `learners(school_id, class_id)`, `assessments(learner_id, term_id)`,
`payments(invoice_id)`, `sessions(expires_at)`, `audit_log(school_id, at)`.

The only strong database rules are the two `unique` constraints above. They
block the duplicate admission number and the duplicate receipt even if the API
has a bug.

## 4. Sign-in with hashed passwords

1. **Create:** `POST /api/auth/register` makes the school, the admin user and
   the first term in one transaction. The password goes through Argon2id
   (memory 19 MiB, time cost 2, parallelism 1 — the OWASP starting point) or
   bcrypt cost 12. Store only the hash string.
2. **Log in:** `POST /api/auth/login` reads `users` by `lower(email)`, compares
   with the hash, and on success creates a session:
   - 32 random bytes, hex.
   - Store `sha256(token)` in `sessions`, with `expires_at` 8 hours ahead.
   - Set the cookie `__Host-somo=token; HttpOnly; Secure; SameSite=Lax; Path=/`.
3. **Every request:** read the cookie, hash it, look up the session, join the
   user, reject if expired. This is the only identity the server trusts.
4. **Log out:** delete the session row and clear the cookie. All sessions end
   when a password changes.
5. **Reset:** `POST /api/auth/password-reset` always replies "if that email is
   known, a link was sent". The link holds a single-use token with a 30 minute
   life. This needs an email sender (Resend, Postmark or SES) and a verified
   sender domain. Without it, an admin must reset a password in person.
6. **Limits:** five failed logins lock the account for 15 minutes; count by
   email and by IP. One message for a wrong email and a wrong password:
   "Email or password is not correct."
7. **Staff accounts:** an admin invites a teacher by email. The invite sets the
   role and the classes. The user picks their own password from the link.

Do not keep the current "sign in as" role picker in a real deployment. It is a
demo control. Keep it behind a `VITE_DEMO` flag for the public demo only.

## 5. Role checks on the server

The client rules already exist as plain functions in `src/lib/rules.js`. Use the
same file on the server:

```js
import { can, canManage } from '../src/lib/rules.js';
```

Add one middleware per area, not one per page:

```js
// area: 'learners' | 'fees' | 'academics' | ...
const guard = (area) => async (req) => {
  if (!req.user) throw unauthorized();
  if (!can(req.user.role, area)) throw forbidden();
};
```

Pages are not the real unit in an API. Rows are. So each route also needs an
ownership check:

| Who | May read | May write |
|---|---|---|
| Admin | Everything in the school | Everything in the school |
| Teacher | Learners, marks, reports for their `staff_classes` | Marks for their classes and subjects only |
| Learner | Own row, own marks and invoices | Nothing |
| Parent | Rows of linked children only | Nothing |

The row checks are in `server/access.js` (written, with tests in
`tests/access.test.js`). The API loads the row and the user's links in the same
transaction, then calls one check. Return `404` for another school's row, not
`403`, so the API does not confirm that the row exists.

CSRF: the cookie is `SameSite=Lax`, which blocks form posts from other sites.
Add a double-submit token for state-changing calls, and check the `Origin`
header against an allow-list. `SameSite=Lax` alone is not enough for old
browsers.

## 6. API map

Each action in `src/lib/store.jsx` gets one endpoint. This keeps the page code
close to what it is now.

| Store action today | Endpoint | Checks |
|---|---|---|
| `signIn` / `signOut` | `POST /api/auth/login`, `POST /api/auth/logout` | rate limit, audit |
| session restore | `GET /api/auth/me` | session |
| `updateSchool` | `PATCH /api/school` | admin |
| `addLearner` | `POST /api/learners` | admin. Server makes `adm` with `nextAdmissionNumber`, adds subjects, creates the term invoice — one transaction |
| `updateLearner` | `PATCH /api/learners/:id` | admin only; a teacher changes marks only |
| `deleteLearner` | `DELETE /api/learners/:id` | admin, soft delete, audit |
| `setMark` | `PUT /api/marks` | `validateMark`, teacher owns class and subject |
| `addInvoice` | `POST /api/invoices` | admin, items must sum to total |
| `addPayment` | `POST /api/invoices/:id/payments` | `validatePayment`, row lock, unique reference, audit |
| `addArea` / `removeArea` | `POST` / `DELETE /api/subjects` | admin |
| `addTeacher` / `deleteTeacher` | `POST` / `DELETE /api/staff` | admin |
| `addAnnouncement` / `deleteAnnouncement` | `POST` / `DELETE /api/announcements` | admin posts; audience filter on read |
| `resetDemo` | none | dev only |

Reads: one `GET /api/bootstrap` per sign-in (school, classes, subjects, terms,
login user), then `GET /api/learners?class=&page=`, `GET /api/learners/:id`,
`GET /api/marks?...`, `GET /api/fees?...`, and so on. Server paging uses the
same `paginate()` rule.

Every write returns the saved row, so the page updates from the server answer
and not from a guess.

Payments need one more rule: the balance is calculated **inside** the
transaction with `SELECT ... FOR UPDATE` on the invoice. Two clicks at the same
moment must not both pass the balance check.

## 7. Migration of the current demo data

1. Add `GET /api/export` shape to a small script that reads the
   `somo.data.v2` value and posts it to `POST /api/import` once, as the admin.
2. The import maps `assessments` keys `"l1|English"` to `learner_id` and
   `subject_id`, and creates the Term 2 invoice and payments as they stand.
3. Run the import against the staging database, then compare counts: learners
   20, invoices 21, payments, marks. Print the totals and check them by hand.
4. Keep the demo mode in the public build. Real schools start with an empty
   school and add learners.

## 8. Client changes

Small and local:

- `src/lib/store.jsx` becomes a data layer that calls the API. Function names
  stay the same, so pages change little. `signIn` sends a request; the store
  keeps the user object from `GET /api/auth/me`.
- Remove the `sessionStorage` session and the 8-hour client timer. The cookie
  is the session now.
- `Auth.jsx` sends email and password to the API. Remove the role picker for
  real accounts. Remove the "any password works" note.
- `Dashboard.jsx` loads the school from the API. The "View as (demo)" switch
  stays only in demo builds.
- `deploy/worker.js` CSP must allow the API origin: `connect-src 'self'
  https://api.example.org`. Put the API on a subdomain of the school's own
  domain so the cookie stays first-party.
- Set `credentials: 'include'` and an exact CORS origin. No `*` with cookies.

## 9. Work plan and effort

Estimates are person-days for one developer who knows the code. They are
estimates, not promises.

| Phase | Work | Days |
|---|---|---|
| 0 | Pick the host and the email sender. Decide the API domain. Write the schema. | 0.5 |
| 1 | Postgres schema, migrations, seed of classes and subjects, `npm run db:migrate` | 2–3 |
| 2 | Auth: register, login, logout, session middleware, Argon2id, rate limit, reset email | 2–3 |
| 3 | Read API and client data layer swap. Dashboard and pages load from the server | 3–4 |
| 4 | Write API with transactions for learners, marks, invoices, payments. Audit log | 4–5 |
| 5 | Ownership rules: teacher classes, parent children, learner self. Server tests for each | 2 |
| 6 | Hardening: CSRF, CORS, headers, input limits, error shapes, request log | 2–3 |
| 7 | Staging, data import, backup restore drill, load check with 20 users | 2 |
| 8 | Production deploy, DNS, monitoring, runbook, handover | 1–2 |

**Total for the base backend: about 18–25 person-days.** That gives sign-in,
server-side roles, a shared database and an audit log. It does not include new
screens.

After that, each missing module is its own small project:

| Module | Days | Depends on |
|---|---|---|
| Attendance (daily register, reports) | 4–6 | base backend |
| Library (books, borrow, return) | 4–6 | base backend |
| Multi-child parent portal | 2–3 | base backend |
| Staff permissions per user, permission editor | 3–4 | base backend |
| M-Pesa Daraja (STK push, callback, matching) | 5–8 | base backend, paybill, public HTTPS callback |
| SMS to parents | 2–3 | SMS sender account |
| Report card PDF on the server | 2–3 | base backend |

## 10. Running cost, roughly

Small school, about 30 staff and 500 learners:

- Node host: free tier or about $7 a month.
- Managed Postgres, 1 GB: free tier to about $15 a month, more with backups.
- Domain: about $12 a year.
- Email sender: free tier for a few hundred messages, then pay per message.
- SMS and M-Pesa: per message and per transaction.

Check current prices before you commit. The numbers move.

## 11. What I need from you to build it

1. **A host account** for the API and the database (Render, Railway or Fly).
   Add its token in Settings → Project settings → Secrets. Do not paste a key
   in chat or in a file.
2. **A decision** on the host and on the API domain, for example
   `api.yourschool.ac.ke`.
3. **An email sender** and a verified domain, for invitations and password
   reset. Without it, resets must be done by an admin by hand.
4. **A written data rule**: who may see learner data, how long you keep it, and
   the guardian consent wording. Kenyan schools handle children's data, so this
   is not optional.
5. **A backup plan**: where the daily dump goes and who restores it. I can
   write the script and test one restore.

## 12. Testing the backend

- Unit tests for `server/access.js` — one test per role and row type.
- API tests with a throwaway database: bad password, locked account, expired
  session, another school's learner, teacher on a class they do not own,
  overpayment, duplicate receipt, two payments at once.
- One test that proves a hash is in the database and the plain password is not.
- A test that an admin can restore a backup dump into a clean database.

The page tests stay as they are. The 8 rule tests in `tests/rules.test.js`
already cover the shared logic, and the server imports the same file.

## 13. Order of work

Build the backend before attendance, library and M-Pesa. Each of those needs
real accounts and a shared record to mean anything. Do not add their screens
before it: that would be the dummy functionality the audit forbids.

Keep this site live as the public demo while the backend is built on a separate
branch and a staging database. Move real learners in only after phase 7 passes.
