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

The built site then calls that origin with credentials. The site CSP in `deploy/worker.js` allows `https:` in `connect-src`, so cross-origin calls work.

Redeploy the site after changing `VITE_API_URL` or the CSP.

## 3. Neon

The database is already migrated on the Neon project `ancient-breeze-97343235` (branch `production`). If you change the schema, run `npm run db:migrate` against the Neon connection string again.
