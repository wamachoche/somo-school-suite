# Security notes

Short, checkable notes on what the code does. Tests live in
`tests/security.test.js`.

## The demo

The demo is a browser-only sample school. It does not create an account and it
makes no authentication request:

- "Try the demo" calls `startDemo(role)` in `src/lib/store.jsx`. That loads
  `src/lib/seed.js` into memory and sets a session with `demo: true`.
- `setDemoMode(true)` in `src/lib/api.js` makes every `apiRequest` and
  `ensureCsrf` call throw before a network request is made, so a demo session
  cannot read or change a real school even by mistake.
- Demo records change only in React state. A reload gives a fresh copy. The
  "Reset demo data" button in the sidebar restores the seed at any time.
- No demo email or password exists, so there is nothing to share or leak.
- A real account is separate: it is created by `POST /api/auth/register` on the
  server and needs an email and a password.

## Sessions

- Password hashes use bcrypt with cost 12.
- A session is a random 32-byte token in an `HttpOnly` cookie (`__Host-somo` in
  production, so it must be `Secure`, `Path=/`, no `Domain`).
- Only a SHA-256 of the token is stored in `sessions`.
- Absolute limit: 8 hours. Idle limit: 30 minutes (`SESSION_IDLE_MINUTES`).
- A new sign-in, a password change and signing out end the old session rows.
- In production the cookies use `SameSite=None; Secure` because the site and the
  API are on different sites. They are never sent in a URL.

## CSRF and origin

- `GET /api/auth/csrf` sets a CSRF cookie before sign-in.
- Login, register, logout, password change and every other write need
  `x-csrf-token` to match the `somo_csrf` cookie.
- Writes must come from an allowed `Origin` (or `Referer` when the browser
  sends no `Origin`).
- Writes with a body must be `application/json`.

## Access control

`server/access.js` holds the row checks. Every route passes the signed-in user,
the row loaded from the database, and the user's links (classes, children). A
row from another school, another class or another family is a 404. A role that
may not use an area is a 403. Client values for school, role, balance or grade
are not trusted.

## Validation and errors

- Marks are whole numbers 0 to 100; payments are whole Ksh, above zero and not
  over the balance; invoice items are limited to 20; dates are real and not in
  the future; phone numbers allow digits, spaces, `+` and `-`.
- Queries are parameterised. Money is integer Ksh.
- Errors carry a code and a short message only. Stack traces, SQL text and file
  paths are not returned.
- The server log redacts cookies, `x-csrf-token`, `set-cookie` and the
  authorization header. A failed login logs only a short hash of the email.

## Audit and monitoring

- `audit_log` is append only, enforced by a database trigger.
- It records registration, sign-in, failed sign-in, password change, learner
  create/update/delete, marks, invoices, payments, learning areas and notices.
- `GET /api/security/summary` (admin only) counts sign-ins, failed sign-ins and
  password changes for the last 24 hours. It returns counts only.

## Rate limits

- Every API route is limited to 300 requests per minute per IP
  (`RATE_LIMIT_MAX`). The health check is exempt.
- Sign-in and registration are limited to 10 tries per minute per IP
  (`LOGIN_RATE_MAX`).
- `GET /api/auth/csrf` is limited to 60 per minute per IP.
- Five wrong passwords lock one account for 15 minutes.
- In production the limits are always on. The test run turns the global limit
  off so one file can make many requests.

## Environment

`server/env.js` runs before the pool is made. It stops the API when
`DATABASE_URL` is missing. In production it also requires `ALLOWED_ORIGIN` to be
an https origin with no path, and it warns when `DATABASE_SSL` is not `true`.

Every environment name that looks like a credential (`*_TOKEN`, `*_API_KEY`,
`*_SECRET`, `*_PASSWORD`) and is not one of the app's own names is deleted from
`process.env` at start-up. So a GitHub or database-provider key that sits in the
same `.env` file is not reachable from a route, a log line or an error page.

## Dependencies and secrets

- `npm run security:secrets` scans every git-tracked text file for private key
  blocks, cloud and API tokens and database URLs with a real password. It also
  fails when `.env`, `.env.local`, `.pgdata` or `dist` is tracked.
- `npm run security:audit` runs `npm audit --omit=dev`. CI runs the same check and
  now blocks a merge on a high or critical finding in a package the live site runs.
  The install step also lists build and test tools; one critical finding there (as of
  December 2026) is in a tool that is not shipped, so it does not block.
- `.env`, `.env.local`, `.pgdata`, `node_modules` and `dist` are in
  `.gitignore`. The build has no source maps.
- A secret belongs in the host's environment settings, never in a file that git
  tracks. If a key is ever committed, rotate it: deleting the file is not
  enough, because the key stays in the history.

## Database

- The API uses one Postgres role. Give that role only `SELECT`, `INSERT`,
  `UPDATE` and `DELETE` on the app tables and `USAGE` on the schema. Do not use
  the database owner or a superuser for the API.
- Hosted Postgres should use TLS (`DATABASE_SSL=true`, `sslmode=require`).
- Every query is parameterised. Table and column names in a query are fixed in
  the code, never taken from a request.
- The audit table blocks updates and deletes with a trigger.

## Exposed files

The repository holds source only. It has no `.env`, no database folder, no
build output and no source maps. The public folder holds only the SPA rewrite
rule and the six sample preview images that the site shows. Debug scripts,
screenshots and old audit notes are not part of the app.

## Hosting headers

The static site must send the CSP, `X-Frame-Options`, `Referrer-Policy`,
`Permissions-Policy`, HSTS and `nosniff` headers. The exact values are in
`docs/HOSTING.md`, `vercel.json` and the meta tag in `index.html`.

## Not in place

- No encrypted backup schedule and no restore drill is documented yet.
- Self-service password reset depends on the email provider being configured. A
  password change needs the current password.
- No CSV import endpoint exists; CSV export is browser-side and quotes cells
  that start with `=`, `+`, `-` or `@`.

## Hardening of accounts, files, payments and messaging

- **Roles.** Only a `super_admin` can create or promote a `super_admin`. You
  cannot change your own role, and the last manager of a school cannot be
  demoted, disabled or deleted. Sessions are revoked when a password, role or
  status changes, or when an account is deleted.
- **M-Pesa callback.** The callback lives at `/api/mpesa/callback/<secret>`
  (set `MPESA_CALLBACK_SECRET` in Render). A wrong secret gets 404. A claimed
  success must match the amount that was requested, must carry a receipt, and is
  confirmed with Safaricom's STK query before it is saved. A receipt number can
  settle only one transaction (migration 011). Settled transactions never change.
- **Files.** Object keys must be `schools/<schoolId>/<documents|resources>/<name>`.
  Other schools' keys return 404. Documents are for school managers, head
  teacher, deputy and registrar; resources can be read by every signed-in role
  and written by managers, leaders and teachers. Uploads are limited to PDF,
  JPEG/PNG/WebP, plain text, CSV and Word/Excel/PowerPoint files.
- **Messaging and AI.** SMS is limited to 10 requests a minute, 50 recipients,
  Kenyan numbers only. The test email goes only to the signed-in user. The AI
  assistant is for staff only, accepts only user/assistant messages and is
  rate-limited. Students and parents cannot record attendance or send alerts.
- **Invoices.** An STK push may name an invoice of the same school, for no more
  than its balance. A verified payment is credited to it once, as an `M-Pesa`
  payment with the receipt number. If it cannot be applied (balance changed,
  receipt already used), the transaction stays `success` with a note and the
  office records it by hand.
- **Records.** Medical and discipline records accept only a learner of the same
  school.
