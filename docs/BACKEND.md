# Somo backend — runbook

Status: the API is built and tested against a real Postgres. The public demo
runs in the browser only; a real school account uses this API. The API is not
deployed yet.

Read [BACKEND-PLAN.md](BACKEND-PLAN.md) for the design. This page is how to run
what exists.

## What is built

| Part | File |
|---|---|
| Postgres schema, 16 tables, constraints, append-only audit log | `server/migrations/001_init.sql` |
| Pool, migration runner, transaction helper | `server/db.js` |
| Password hashing (bcrypt, cost 12), sessions, cookies, CSRF | `server/auth.js` |
| Row-level ownership checks | `server/access.js` |
| Routes: auth, learners, marks, fees, school, notices, audit | `server/routes/*.js` |
| API server | `server/app.js`, `server/index.js` |
| Local Postgres from npm, no system install | `scripts/dev-db.mjs` |
| Tests: API, access, rules, security and hardening tests | `tests/` |

## Run it on your machine

```bash
npm install
npm run dev:db     # starts Postgres on port 55432 and runs the migrations
npm run server     # in a second terminal
```

`dev:db` prints the connection string. Put it in `.env` as `DATABASE_URL` (copy
`.env.example`) if you start the server another way. The API listens on port
8080 by default.

Check it:

```bash
curl http://localhost:8080/api/health
```

## Environment variables

| Name | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string. |
| `DATABASE_SSL` | hosted | `true` for Neon, Aiven and other hosted Postgres. |
| `PORT` | no | Default 8080. |
| `NODE_ENV` | hosted | `production` turns on the `__Host-` cookie and HSTS. |
| `ALLOWED_ORIGIN` | hosted | The site that may call the API, for example `https://somo.example.org`. Comma-separated. |
| `LOGIN_RATE_MAX` | no | Sign-in tries per minute per IP. Default 10. |
| `RATE_LIMIT_MAX` | no | Requests per minute per IP on every route. Default 300. |
| `SESSION_IDLE_MINUTES` | no | Minutes without a request before the session ends. Default 30. |
| `LOG_LEVEL` | no | `info` in production, `debug` otherwise. |

No secret is stored in the repository. Put these values in the host's own
environment settings.

## API

All routes return JSON. An error looks like
`{ "error": { "code": "not_found", "message": "..." } }`.

| Method and path | Who | Notes |
|---|---|---|
| `GET /api/auth/csrf` | public | A token for the login and register forms. Sets the `somo_csrf` cookie. |
| `POST /api/auth/register` | public | New school, admin, classes, subjects, terms. Sets the session cookie. |
| `POST /api/auth/login` | public | Rate limited. Locks an account for 15 minutes after 5 wrong tries. |
| `POST /api/auth/logout` | signed in | Deletes the session. |
| `GET /api/auth/me` | signed in | The user and the school. |
| `GET /api/bootstrap` | signed in | School, classes, subjects, terms, and the parent's children. |
| `GET /api/learners` | admin, teacher | Paged: `page`, `size`, `classId`, `q`. A teacher sees own classes. |
| `GET /api/learners/:id` | by row rule | Learner and latest invoice. |
| `POST /api/learners` | admin | Makes the admission number and the term invoice in one transaction. |
| `PATCH /api/learners/:id` | admin | Name, class, gender, guardian, active. |
| `DELETE /api/learners/:id` | admin | Soft delete. Marks stay for old reports. |
| `GET /api/marks?learnerId=&termId=` | by row rule | Subjects of the class with the saved mark. |
| `PUT /api/marks` | admin, teacher | 0 to 100. A teacher needs the class and subject pair. |
| `GET /api/invoices?learnerId=` | admin, parent | Invoices with items, payments and balance. |
| `GET /api/invoices/:id` | by row rule | One invoice. |
| `POST /api/invoices` | admin | Items must add up to the total. |
| `POST /api/invoices/:id/payments` | admin | Locks the invoice, checks the balance and the receipt number. |
| `GET /api/announcements` | signed in | Filtered by audience. |
| `POST`, `DELETE /api/announcements` | admin | |
| `GET /api/audit` | admin | Last 200 changes. The table blocks edits and deletes. |
| `GET /api/health` | public | Liveness check. |

### Security in this API

- Passwords are bcrypt hashes, cost 12. The plain password is never stored.
- The session token is in an `HttpOnly`, `SameSite=Lax` cookie. In production it
  is `Secure` and uses the `__Host-` prefix. The database stores only a SHA-256
  of the token.
- Every write needs the `x-csrf-token` header to match the `somo_csrf` cookie.
- A write with an `Origin` header from another site is refused.
- Role and row checks run on the server for every request (`server/access.js`).
  A hidden row gives 404, so the API does not confirm that it exists.
- Login is rate limited by IP and locks the account after 5 wrong tries.
- A payment takes a row lock, so two clicks at the same moment cannot both pass
  the balance check.
- Postgres unique indexes block a repeated admission number and a repeated
  receipt number, even if the API has a bug.

## Tests

```bash
npm test
```

The API tests start a throwaway Postgres in a temp folder, run the migrations
and stop. They check: a session cookie is HttpOnly and holds a token that is
not in the database; the password is a bcrypt hash; 401 and 403 and 404 for the
right cases; five wrong passwords lock the account; a teacher's class and
subject limits; a parent's child link; overpayment, zero payment, missing and
duplicate receipt numbers; one school cannot read another school's learner;
notices go only to their audience; and the audit log cannot be edited.

## Deploy

1. Make a Postgres database. Neon has a free plan and needs `DATABASE_SSL=true`.
2. Make a Node service on a host that runs a process (Render, Railway, Fly).
   Build command `npm install`, start command `npm run server`.
3. Set the environment variables above. Set `NODE_ENV=production`.
4. Point the site at the API with `ALLOWED_ORIGIN`, and put the API on an HTTPS
   domain. The cookie needs HTTPS.
5. Run `npm run db:migrate` once against the hosted database, or let the server
   do it at start, which it does now.
6. Set up a daily dump and test one restore. Do this before real learner data.

## Not built yet

- The public demo still uses in-memory sample data on purpose. Only login and
  registration call the API; the dashboard screens are not wired to the real
  school records yet.
- Staff invites by email and password reset by email need an email sender.
- Sessions are cleaned when someone signs in. A scheduled delete is better.
- Backups, monitoring and the import of the demo data are not done.
- M-Pesa, SMS, attendance and the library need work on top of this API.

## API reference

`docs/openapi.json` lists every endpoint (OpenAPI 3). It is generated from the route files with `npm run docs:api`, and a test fails if it is out of date. Open it in any OpenAPI viewer (for example editor.swagger.io).
