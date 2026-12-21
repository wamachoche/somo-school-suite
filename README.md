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

## Security

Read [docs/SECURITY.md](docs/SECURITY.md) for the controls that are in place and
the items that are still open.

Roles: the admin sees every page. The teacher sees learners, academics, reports,
timetable and notices. The parent sees one learner, report cards, fees and
timetable. The learner sees their own marks, report card and timetable. Route
guards check these rules on every page, not only in the sidebar.

## How it works

- React 18, Vite 5 and React Router 7.
- The demo keeps its sample school in memory in the browser. Seed data is in
  `src/lib/seed.js` and the store is in `src/lib/store.jsx`.
- A real school account uses the API in `server/` and a Postgres database.

## Backend

The API is built in `server/`: Node, Fastify and Postgres. It has real sign-in
with bcrypt password hashes, an `HttpOnly` session cookie, server-side role and
row checks, and one shared school database. Read [docs/BACKEND.md](docs/BACKEND.md)
to run it, and [docs/BACKEND-PLAN.md](docs/BACKEND-PLAN.md) for the design.

```bash
npm run dev:db   # local Postgres, no system install
npm run server   # API on port 8080
npm test        # rules, access, API and security tests
```

The website now calls the API when you are signed in, with cookies and CSRF.
See [docs/HOSTING.md](docs/HOSTING.md) to host the backend and point the site at it.

## Security details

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
- Hashed assets are cached for a year; HTML is always revalidated.
- Printed fee statements escape every field taken from a record.
- The session is an `HttpOnly`, `Secure`, `SameSite` cookie. It ends after 30
  idle minutes or 8 hours, and a new sign-in rotates the token.
- Every write needs a CSRF token, an allowed `Origin` and a JSON body. Login
  and registration need one too.
- Emails are normalised and checked, and passwords need 8 or more characters.
- Role and school rules are checked on the server for every request
  (`server/access.js`).
- Marks, admission numbers and payments are validated on the server before
  they are saved.
- CSV export is protected from spreadsheet formula injection.
- `npm run security:secrets` scans every tracked file for credentials, and
  `npm run security:audit` reports known dependency problems.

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
