# Somo School Suite — Phase 1 audit

Date: 2026-12-21. Branch: deploy-main (level with gh/main at 4e85c8f).

## 1. Technology stack

- Frontend: React 18, Vite 5, React Router 7. Plain JSX (no TypeScript). Inline CSS in `src/styles.css` + `src/styles/extras.css`. No component library, no TanStack Query, no React Hook Form, no Zod.
- Backend: Node 22+, Fastify 5, `pg` (node-postgres), bcryptjs. Modular routes in `server/routes/*.js`, access checks in `server/access.js`.
- Database: PostgreSQL. Schema in `server/migrations/001_init.sql` + `002_session_hardening.sql`. 16 tables. Pool size 10.
- Auth: HttpOnly session cookie (SHA-256 of token stored), CSRF double-submit, bcrypt cost 12, rate limits, account lockout.
- Hosting: static site on Render (frontend), Node service on Render (backend), Neon Postgres. Vercel headers in `vercel.json`.
- Tests: Node built-in test runner, 68 tests (access, api, hardening, rules, security). No component or E2E tests.

## 2. Architecture

- SPA with route-based lazy loading in `src/App.jsx`.
- Single global store (`src/lib/store.jsx`) holds demo + real data in one shape. Demo keeps sample school in memory; real sessions load `/api/bootstrap`.
- Backend is multi-tenant by `school_id` on every table. Access control in `server/access.js`.
- Migrations run at server start. Audit log is append-only via trigger.

## 3. Modules implemented

Frontend + backend wired:
- Learners (CRUD, soft delete, paging, search, CSV export)
- Academics / marks (grid entry, learning areas add/remove, grade calc)
- Report cards (single + bulk, print)
- Fees (invoices, payments, balance, receipts)
- Announcements (create/delete, audience filter)
- Analytics (overview KPIs, class means, fee collection)
- Auth (register school, login, logout, password change)

Frontend only (demo data, no backend):
- Timetable (static grid, lunch slot)
- Staff list (`src/dash/People.jsx` reads `data.teachers`, add/delete local only)
- People page

Not implemented (master prompt asks for them):
- Staff management backend (employee records, departments, leave, attendance)
- Attendance (student + staff)
- Timetable conflict detection, teacher/classroom allocation
- Academic years/terms/semesters management UI (seeded on register, not editable)
- Class/stream management UI
- Subjects/learning areas beyond extras (standard list fixed in seed)
- Examinations scheduling, assessment types
- Library, inventory, transport, boarding, meals, medical, discipline, homework, resources, events, documents, alumni
- Parent/student dedicated portals (only personal overview exists)
- Notifications (SMS/email) — only in-app announcements
- M-Pesa Daraja integration
- Multi-campus, offline support, AI insights
- TypeScript, TanStack Query, RHF, Zod
- Component/E2E tests, OpenAPI docs

## 4. Security status

In place (see docs/SECURITY.md, tests pass):
- 401/403/404 on private APIs, origin-limited CORS, no-store on auth responses, cookie credentials, x-csrf-token on writes, no auth tokens in browser storage, HSTS, nosniff, CSP, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy.
- bcrypt cost 12, session SHA-256, idle 30 min / absolute 8 h, rotation on sign-in.
- Rate limits (global 300/min, login 10/min), account lockout after 5 tries.
- Parameterised queries, money as integer Ksh, input validation, CSV formula-injection protection.
- Audit log append-only trigger.
- Tenant isolation by school_id + access checks.

Open items:
- Render static site still needs the six security headers and `/*`→`/index.html` rewrite applied in dashboard (values in docs/HOSTING.md).
- No email sender → no self-service password reset, no staff invites.
- Sessions cleaned only on sign-in; needs scheduled delete.
- No automated backups/restore drill documented.
- No CSV import endpoint.
- No M-Pesa, SMS, attendance, library.
- CSP `connect-src` must include API origin when cross-origin.
- Only 4 roles vs 11 requested; no permission granularity beyond area-level.

## 5. Key defects / risks found

- `src/dash/Timetable.jsx` uses `data.learners[0]?.cls` and fixed teacher list; not multi-tenant.
- `People.jsx` and `Timetable.jsx` not wired to backend; teacher records local only.
- `src/lib/store.jsx` `loadAll` calls `/api/assessments` which exists; OK.
- Roles hardcoded in 4 places: `src/lib/rules.js`, `server/access.js` (via import), `src/dash/Dashboard.jsx` NAV/ROLE_OPTIONS, DB constraint. Adding a role requires touching all.
- No soft-delete filter on some queries? learners filter deleted_at; OK.
- `server/routes/fees.js` `GET /api/invoices` requires learnerId; frontend loops per learner — N+1 but acceptable for small schools.
- No pagination on invoices/announcements/audit beyond limits.
- Frontend `switchRole` (demo) mutates session role without server; demo only, OK.

## 6. Prioritized improvement plan (matches master prompt phases)

Phase 2 — Foundation (start here):
1. Expand RBAC to the 11 requested roles (additive; keep existing 4). Migration 003.
2. Add staff management module (backend + frontend), replacing local-only teachers.
3. Add student attendance module (backend + frontend).
4. Add timetable conflict detection (frontend + optional backend).
5. Add settings/academic-year/term/class/subject management endpoints.

Phase 3 — Core operations: examinations & report approval workflow, bulk marks upload, student promotion/transfer.

Phase 4 — Finance: M-Pesa Daraja (STK push + callback), receipts PDF, refunds, expense management.

Phase 5 — Portals & comms: parent/student dedicated views, email/SMS, notifications.

Phase 6 — Advanced: library, inventory, transport, boarding, meals, medical, discipline, homework, events, documents, alumni, analytics, AI, offline, multi-campus.

Phase 7 — Hardening: TS migration, tests (component + E2E via Playwright), OpenAPI, backups, monitoring.

## 7. What this session will implement

- This audit document.
- RBAC expansion to 11 roles (migration + rules + access + frontend).
- Staff management module (backend routes + frontend page, wired to API).
- Student attendance module (backend routes + frontend page, wired to API).

Everything else remains documented but not built. No commit/push unless requested.