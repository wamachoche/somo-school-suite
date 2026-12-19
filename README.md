# Somo School Suite

Somo is a school platform for Kenyan schools. One workspace for learners,
learning areas, marks, report cards, fees, timetables and announcements.
It supports CBE (PP1 to Grade 9) and 8-4-4 (Form 3 and Form 4).

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Build

```bash
npm run build
npm run preview
```

`dist/` holds the static build. Any static host works: set the build command to
`npm run build`, the output directory to `dist`, and rewrite all routes to
`/index.html` (single-page app).

## Demo

Sign in with any email and password. The workspace starts with sample learners,
marks, fee invoices and announcements. Data is kept in the browser's
`localStorage`; use the role switch in the sidebar to view the app as an admin,
teacher, learner or parent.

## Structure

- `src/site` public site: landing page, pathway finder, sign in, register.
- `src/dash` school dashboard: overview, learners, academics, reports, fees,
  timetable, analytics, staff and notices.
- `src/lib/seed.js` sample data, CBE and 8-4-4 grade rules.
- `src/lib/store.jsx` data store with localStorage persistence.

## Notes

The demo is a front-end only build. There is no server, so all data stays in the
browser on the device that entered it.
