# Somo School Suite

A school management site for Kenyan schools. It covers CBE and 8-4-4 classes:
learners, learning areas, marks, report cards, fees, timetables, analytics,
teachers and announcements.

**Live site:** not hosted (see Deploy below).

## Try the demo

1. Open the live link.
2. Click **Open the live demo**.
3. Pick a role on the sign-in page: School admin, Teacher, Learner or Parent. No password is needed.
4. Use **View as** in the sidebar to switch roles at any time.

The demo has 20 learners, 7 teachers, marks for three terms, fee invoices and
announcements.

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm run build   # dist/
npm test        # rules and validation tests
```

## Audit

Read [docs/AUDIT.md](docs/AUDIT.md) for the full audit: confirmed bugs, fixes,
security assessment, missing modules, known limits and the production checklist.

Read [docs/BACKEND-PLAN.md](docs/BACKEND-PLAN.md) for the plan to add the missing
backend: real sign-in with hashed passwords, server-side role checks, one shared
school database, the API map, work phases, effort and running cost.

Roles: the admin sees every page. The teacher sees learners, academics, reports,
timetable and notices. The parent sees one learner, report cards, fees and
timetable. The learner sees their own marks, report card and timetable. Route
guards check these rules on every page, not only in the sidebar.

## How it works

- React 18, Vite 5 and React Router 6.
- All data lives in `localStorage`. There is no server and no database.
- Seed data is in `src/lib/seed.js`. The store is in `src/lib/store.jsx`.

## Backend

The API is built in `server/`: Node, Fastify and Postgres. It has real sign-in
with bcrypt password hashes, an `HttpOnly` session cookie, server-side role and
row checks, and one shared school database. Read [docs/BACKEND.md](docs/BACKEND.md)
to run it, and [docs/BACKEND-PLAN.md](docs/BACKEND-PLAN.md) for the design.

```bash
npm run dev:db   # local Postgres, no system install
npm run server   # API on port 8080
npm test         # rules, access checks and 15 API tests
```

The website now calls the API when you are signed in, with cookies and CSRF.
See [docs/HOSTING.md](docs/HOSTING.md) to host the backend and point the site at it.

## Security

The demo workspace needs no password and keeps its sample data in the browser.
The real account flow uses the API in `server/` with hashed passwords, a
session cookie and server-side role checks. Do not put real learner records in
the demo.

The hosting layer is hardened:

- Strict Content-Security-Policy on every response (own scripts only, fonts
  from Google Fonts, no other origins).
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY` and `frame-ancestors 'none'` to block framing.
- `Referrer-Policy: strict-origin-when-cross-origin` and a strict
  `Permissions-Policy`.
- Only `GET` and `HEAD` are accepted; other methods get a 405.
- Hashed assets are cached for a year; HTML is always revalidated.
- Printed fee statements escape every field taken from a record.
- The sign-in session is kept in `sessionStorage`, ends when the tab closes and
  expires after 8 hours.
- Emails are normalised and checked, and passwords need 8 or more characters.
- Role rules are checked on every route (`src/lib/rules.js`).
- Marks, admission numbers and payments are validated before they are saved.
- CSV export is protected from spreadsheet formula injection.

For a real school deployment you also need a server: real sign-in with hashed
passwords, server-side role checks on every request, and a database with daily
backups. The current site cannot provide those.

## Deploy

The site is a static Vite build (`npm run build`, output `dist`). Host it on any
static host. The backend is a Node service (see docs/HOSTING.md).

Options:
- Frontend: Vercel, Netlify, Cloudflare Pages, or GitHub Pages.
- Backend: Render, Railway, Fly.io, or a VPS with Docker (Dockerfile included).
- Database: Neon (already migrated) or any Postgres.

For Vercel: import the repo, keep the Vite preset (`npm run build`, output
`dist`). `vercel.json` adds the SPA rewrite and the same security headers.

Set `VITE_API_URL` to your API origin when you build the site.
