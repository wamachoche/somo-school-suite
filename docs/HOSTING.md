# Hosting the backend and wiring the site

## 1. Host the Node API

The API is a normal Node service. It needs Node 22+ and a Postgres database.

### Environment variables (set these on the host)

- `DATABASE_URL` — the Neon (or other Postgres) connection string.
- `DATABASE_SSL` — `true` for any hosted database.
- `NODE_ENV` — `production`.
- `PORT` — the port the host gives you (Render/Fly set this automatically).
- `ALLOWED_ORIGIN` — the exact site origin, e.g. `https://somo-school-suite-ov294x.freebuff.site`. No trailing slash. Comma-separate for more than one.
- `LOGIN_RATE_MAX` — optional, default 10 logins per minute per IP.
- `SESSION_IDLE_MINUTES` — optional, default 30. A session with no request for
  this long ends. The 8-hour absolute limit is fixed in `server/auth.js`.

### Steps (Render example)

1. Create a new Web Service from this repo.
2. Build command: `npm install`.
3. Start command: `npm run server`.
4. Add the env vars above.
5. Before the first start, run the migration once: `npm run db:migrate` (as a one-off job or in the shell).
6. Check `https://<your-api>/api/health` returns `{"ok":true}`.

The API reads `.env` only in development. In production the host injects the variables.

### Cookies and cross-site

In production the session cookie uses `SameSite=None; Secure`, so it works when the site and the API are on different domains. The CSRF token is still checked on every write.

## 2. Point the site at the API

Set `VITE_API_URL` to the API origin when you build the site, for example:

```
VITE_API_URL=https://somo-api.onrender.com npm run build
```

The built site then calls that origin with credentials. Your static host must allow `https:` in `connect-src` (the site CSP) so cross-origin calls work.

Redeploy the site after changing `VITE_API_URL`.

## 3. Browser security headers on the static site

The site is hosted on Render as a static site. Render sets these in the
Dashboard (Settings → Headers) or in a `render.yaml` Blueprint. They are not
read from a file in `dist/`, so add them by hand once per service.

Add these six rules with path `/*`:

| Name | Value |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://somo-school-suite.onrender.com; form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` |
| `X-Content-Type-Options` | `nosniff` |

`style-src` needs `'unsafe-inline'` because the pages use inline style
attributes. Scripts are not allowed inline, and `unsafe-eval` is not allowed.

`vercel.json` holds the same headers for a Vercel deploy. `index.html` also
carries a meta CSP, which is the fallback before the header is set.

SPA routes (`/login`, `/app/people`, `/privacy`) also need one Render rule:
Source `/*`, Destination `/index.html`, Action **Rewrite** (not Redirect).

## 4. Neon

The database is already migrated on the Neon project `ancient-breeze-97343235` (branch `production`). If you change the schema, run `npm run db:migrate` against the Neon connection string again.