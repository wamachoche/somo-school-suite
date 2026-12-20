# Somo School Suite — audit report

Date: 19 December 2026
Audited build: commit before this audit, plus the fixes listed in section 5
Scope: every route, page, form and data action in the repository

## 1. What this application is

Somo is a **front-end demo**. It has:

- React 18, Vite 5 and react-router-dom 6.
- All data in the browser: `localStorage` for records, `sessionStorage` for the session.
- No server, no database, no API, no email service and no payment provider.
- A "View as" role switch, so one person can preview every role.

This matters for the audit. Many items in the brief — server-side
authorization, hashed passwords, SQL injection, CSRF, M-Pesa callbacks,
database migrations, backups and multi-school isolation — **cannot be built or
tested in this codebase**. They need a server and a database. Section 4 explains
each one. I did not add fake versions of them.

## 2. Method

1. Read every file in `src/` (24 files) and the deploy files.
2. Ran the production build.
3. Ran the unit tests.
4. Used the live site in a real browser at phone, tablet and desktop widths.
5. Followed the main workflows: sign in, add learner, enter a mark, take a
   payment, print a report, post a notice, switch role.
6. Checked the limits of each role by opening protected URLs directly.

## 3. Confirmed bugs and their status

Severity: **S1** data loss or wrong money, **S2** wrong information or blocked
work, **S3** rough edge.

| # | Sev | Where | Problem | Root cause | Fix | Status |
|---|-----|-------|---------|-----------|-----|--------|
| 1 | S1 | `src/lib/store.jsx` `setMark` | Saving a mark created a **Ksh 18,000 invoice** out of nowhere. | Invoice creation was tied to marks entry. | Removed. A learner now gets a correct invoice when the learner is added. | Fixed |
| 2 | S1 | `addLearner` | Admission numbers repeated after a delete: number = list length + 1. | Wrong rule for the next number. | `nextAdmissionNumber()` reads the highest number in use and adds one. | Fixed |
| 3 | S1 | `addPayment` | A payment could be **more than the balance**, negative or zero, and the same receipt number could be used twice. | No validation. | `validatePayment()` checks amount, balance and duplicate reference. The store rejects bad input and returns a message. | Fixed |
| 4 | S2 | `setMark` | A mark of `abc` or `150` was saved as `NaN` or an impossible value. | `Number()` result was not checked. | `validateMark()` accepts null or 0–100 only. The grid shows a toast on a bad mark. | Fixed |
| 5 | S2 | Route guards | A teacher could open `/app/analytics` by typing the URL. A learner could open `/app/fees`. | Only the sidebar hid links; routes had one login check. | `RequireRole` checks `PERMISSIONS` on every route and shows a "not allowed" page. | Fixed (client side only — see 4.1) |
| 6 | S2 | `Overview.jsx` | "School mean +N vs Term 1" compared Term 2 with a **copy of Term 2** shifted by one. | Synthetic data used to fake a trend. | The page now compares with the real Term 1 marks, or shows "Term 2 marks" when there is no earlier term. | Fixed |
| 7 | S2 | `Overview.jsx` | Learners card said "+12 this term" always. | Hard-coded text. | Shows the real girl and boy counts. | Fixed |
| 8 | S2 | `Overview.jsx` | Term was hard-coded `'Term 2'` in three pages. | Constant in the module. | `activeTerm(data.school.term)`. | Fixed |
| 9 | S2 | `Auth.jsx` register | County input was ignored, school code was always `NEW-SCHOOL`. | Fields not bound to state. | County is required and saved. Code is made from the school name. | Fixed |
| 10 | S2 | `Auth.jsx` register | A size select did nothing. | Decoration. | Removed. | Fixed |
| 11 | S2 | `deleteLearner` | Marks stayed in storage after the learner was deleted. | Only learners and invoices were filtered. | Marks for that learner are removed too. | Fixed |
| 12 | S2 | `updateLearner` | Moving a learner to a new class left the old subjects. | No re-seed of learning areas. | New class subjects get empty marks. | Fixed |
| 13 | S3 | `Learners.jsx` | Empty name saved silently; long list had no paging. | No message, no pager. | Inline error message, 10 rows per page with pager, phone check. | Fixed |
| 14 | S3 | `Learners.jsx` CSV | Names starting with `=`, `+`, `-` or `@` can run as a formula in a spreadsheet. | Raw values joined with commas. | Every cell is quoted and risky first characters are made safe. | Fixed |
| 15 | S3 | `Modal` | No Escape key, no focus move, no focus trap, no dialog name. | Minimal component. | Escape closes, focus enters and returns, Tab is trapped, `aria-labelledby`. | Fixed |
| 16 | S3 | All pages | No skip link, no `main` landmark on the dashboard. | Missing. | Skip link and `<main id="main">`. | Fixed |
| 17 | S3 | Unknown URL | Any bad path silently went to the home page. | Catch-all redirect. | A real 404 page. | Fixed |
| 18 | S3 | All pages | A render error left a blank screen. | No error boundary. | Error boundary with reload and a way back. | Fixed |
| 19 | S3 | Bundle | One 282 kB script loaded for every page. | No code splitting. | Each dashboard page is lazy loaded. Main script is now 224 kB. | Fixed |

Bugs I found but did **not** fix, because a fix would be fake without a server:

- A parent can change the selected learner in the demo sidebar and see another
  learner's marks. The picker is labelled "demo".
- Any password is accepted. There is no account store.
- Two browser profiles keep separate data. There is no shared school record.

## 4. Security assessment

### 4.1 In place

- Strict CSP meta tag: no inline scripts, no third-party scripts.
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, HSTS,
  `Referrer-Policy`, `Permissions-Policy`, COOP and CORP in `deploy/worker.js`.
- Non-GET requests return 405 on the static host. Paths with `..` return 400.
- React escapes all record text. The fee statement printer escapes values with
  its own `esc()`.
- Session ends after 8 hours and when the tab closes.
- Password field requires 8 characters or more. Email is checked.
- CSV export is protected from formula injection.
- Role permissions are checked on every route (`src/lib/rules.js`).

### 4.2 Not possible in this codebase

These are the OWASP items that need a server. Client code cannot provide them:

| Control | Why it cannot be done here |
|---|---|
| Server-side authorization | There is no server. A route guard can be bypassed by editing the loaded page. |
| Password hashing | There is no account store. The demo accepts any password. |
| Session cookies (`HttpOnly`, `Secure`, `SameSite`) | No server to set them. Session lives in `sessionStorage`. |
| CSRF protection | No cookie-based session and no state-changing API. |
| SQL injection | No SQL and no database. |
| Rate limiting on login | No server request to limit. |
| M-Pesa Daraja callback checks | No server endpoint and no secret key. |
| Multi-school isolation | One workspace per browser profile. |
| Audit log | Could be written to local storage only, which the user controls. That is not an audit trail. |

Recommendation: add a small API (for example Node + Postgres, or Convex) before
any real learner data is entered. The rules in `src/lib/rules.js` are written as
plain functions so the same checks can run on the server.

## 5. Files changed in this audit

| File | Change | Why |
|---|---|---|
| `src/lib/rules.js` | New. Pure permission, validation and paging rules. | One source of truth for the UI and the tests. |
| `src/App.jsx` | Role guards, lazy pages, 404 page, error boundary, loading skeleton. | Stop URL access by role and stop blank screens. |
| `src/dash/ui.jsx` | Accessible modal. | Keyboard and screen-reader support. |
| `src/dash/Dashboard.jsx` | Skip link, `main` landmark, clear demo labels. | Accessibility and honesty. |
| `src/dash/Overview.jsx` | Real term, real comparison, real counts. | Wrong statistics. |
| `src/dash/Learners.jsx` | Paging, validation, safe CSV, real term. | Usability and data safety. |
| `src/dash/Fees.jsx` | Payment errors shown in the form, max amount. | Wrong money is prevented. |
| `src/dash/Academics.jsx` | Toast on a rejected mark. | The user must know why a mark did not save. |
| `src/dash/Reports.jsx`, `src/dash/Analytics.jsx` | Term from school data. | Hard-coded term. |
| `src/lib/store.jsx` | Invoice rule, unique admission numbers, payment and mark validation, clean deletes and class moves. | The four S1/S2 data bugs. |
| `src/main.jsx` | Loads `extras.css`. | Styles for the new pieces. |
| `src/styles/extras.css` | New. Focus rings, skeleton, errors, pager, skip link. | New UI states. |
| `tests/rules.test.js` | New. 8 tests, 40 assertions. | Automated checks for the fixed rules. |
| `package.json` | `npm test` script. | Run the tests. |

## 6. Test results

```
npm run build   → pass, 54 modules, main script 224.10 kB (72.33 kB gzip)
npm test        → 8 tests, 8 pass, 0 fail
```

The tests cover role permissions, admission numbering after a delete, mark
limits, payment limits, duplicate receipts, term parsing, greeting and paging.

Browser checks on the deployed preview and on production, at 390 px wide:

| Check | Result |
|---|---|
| Sign in and open the overview | Pass. Greeting and all four KPI cards use real data. |
| Teacher opens `/app/analytics` by URL | Blocked with the "not allowed" page. |
| Teacher opens `/app/learners` | Allowed, with no add button. |
| Teacher opens `/app/fees` | Blocked. |
| Parent view | 5 links only: overview, reports, fees, timetable, notices. |
| Payment of Ksh 999,999 on a Ksh 5,737 balance | Refused with a clear message. |
| Payment of Ksh 250 | Saved, toast shown. |
| Second payment with the same receipt number | Refused. |
| Escape on an open dialog | Dialog closes. |
| Mark of 150 | Toast shown, old mark kept. |
| Mark of 77 | Saved. |
| New learner | Admission `SOM/26/021`, invoice Ksh 22,500 created at once. |
| Delete a learner | Row and marks removed. |
| Unknown URL | 404 page. |
| Sideways scroll at 390 px | 0 px on overview, learners and timetable. |
| Response headers | 200, CSP present, `X-Frame-Options: DENY`. |

## 7. Performance

- Before: one bundle of 282.70 kB for every page.
- After: 224.10 kB main bundle plus per-page chunks of 3.6–12.1 kB.
- All pages are plain DOM and SVG. No chart library, no image downloads.
- Tables are paged at 10 rows on the learner list.
- No network requests after first load. There is no API to be slow.

Targets for Core Web Vitals cannot be measured here for a real network. The app
has no server round trip, so LCP depends on the first script and the two web
fonts. Fonts load from Google Fonts with `preconnect` and `display=swap`.

## 8. Missing modules (not built, not faked)

The brief asks for these. They do not exist in the current app:

- Attendance: daily, class, teacher, late arrival, absence reports, parent SMS.
- Library: books, categories, borrowing, returns, overdue.
- Parent portal with more than one child.
- Real accounts: activation, password reset, staff permissions per user.
- Staff attendance and staff permissions.
- M-Pesa Daraja, receipts from a provider, SMS and email.
- Database, migrations, backups, pagination on the server, indexes.
- Audit log.

Adding screens for these without a server would be dummy functionality, which
the brief forbids. They need the backend work in 4.2 first.

## 9. Remaining known limitations

1. No server. Data stays in one browser profile.
2. No real sign-in. Any email and any 8-character password are accepted.
3. The role switch is a demo tool. It is not authorization.
4. Teachers can open any class in Academics and Reports. There is no link
   between the signed-in teacher and their assigned classes.
5. One invoice per learner. The data model has no academic year, no streams, no
   discounts and no payment reversal.
6. The report card totals are computed on the client from local data.
7. Tables other than the learner list are not paged.

## 10. Production checklist

Done:

- [x] Production build passes.
- [x] Unit tests pass.
- [x] Security headers set in the deploy worker.
- [x] CSP present.
- [x] Role checks on all routes.
- [x] All form input validated before it is saved.
- [x] No secrets in the repository.
- [x] Live deployment tested on phone, tablet and desktop.

Before real learner data:

- [ ] Add an API and a database.
- [ ] Move password storage to the server with a slow hash (Argon2id or bcrypt).
- [ ] Set an `HttpOnly`, `Secure`, `SameSite=Lax` session cookie.
- [ ] Repeat the permission rules on the server for every request.
- [ ] Add login rate limiting and an audit log.
- [ ] Add database backups and test a restore.
- [ ] Add M-Pesa only with a server callback that checks the amount and blocks
      duplicate transaction IDs.
- [ ] Add a privacy notice and get guardian consent for learner data.
