// Sign-in routes. Passwords are hashed with bcrypt before they touch the
// database, and the session lives in an HttpOnly cookie.
import { randomBytes } from 'node:crypto';
import { AppError, bad, conflict } from '../errors.js';
import {
  burnPasswordTime,
  clearAuthCookies,
  createSession,
  destroySession,
  hashPassword,
  sessionCookieName,
  setAuthCookies,
  verifyPassword,
} from '../auth.js';
import { tx } from '../db.js';
import { seedSchool } from '../seed.js';
import { csrfCookieName } from '../auth.js';
import { audit } from '../audit.js';
import { makeSchoolCode } from '../../src/lib/rules.js';
import { requiredText, text } from '../util.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function cleanEmail(raw) {
  const email = text(raw, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) bad('Enter a valid email address.');
  return email;
}

function cleanPassword(raw) {
  const password = String(raw ?? '');
  if (password.length < 8) bad('The password must have at least 8 characters.');
  if (password.length > 200) bad('The password is too long.');
  return password;
}

const publicUser = (row) => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  schoolId: row.school_id,
});

const publicSchool = (row) => ({
  id: row.id,
  name: row.name,
  code: row.code,
  county: row.county,
});

async function uniqueCode(client, name) {
  const base = makeSchoolCode(name);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(-3).toUpperCase()}`;
    const { rowCount } = await client.query('select 1 from schools where code = $1', [candidate]);
    if (!rowCount) return candidate;
  }
  throw conflict('Could not make a school code. Try another school name.');
}

export async function publicRoutes(app) {
  const db = app.db;
  // The tests raise the limit, so one file can try many sign-ins.
  const max = Number(process.env.LOGIN_RATE_MAX) || 10;
  const limited = { config: { rateLimit: { max, timeWindow: '1 minute' } } };

  // A new school, its first admin, classes, subjects and terms.
  app.post('/api/auth/register', limited, async (request, reply) => {
    const body = request.body || {};
    const schoolName = requiredText(body.schoolName, 'school name', 120);
    const county = requiredText(body.county, 'county', 80);
    const email = cleanEmail(body.email);
    const password = cleanPassword(body.password);
    const hash = await hashPassword(password);

    const created = await tx(db, async (client) => {
      const taken = await client.query('select 1 from users where lower(email) = lower($1)', [email]);
      if (taken.rowCount) conflict('An account with that email already exists. Sign in instead.');
      const code = await uniqueCode(client, schoolName);
      const school = await seedSchool(client, { name: schoolName, county, code });
      const user = await client.query(
        `insert into users (school_id, email, password_hash, role, name)
         values ($1, $2, $3, 'admin', $4) returning *`,
        [school.id, email, hash, schoolName]
      );
      await audit(client, {
        schoolId: school.id,
        actorId: user.rows[0].id,
        action: 'school.register',
        table: 'schools',
        rowId: school.id,
        after: { name: schoolName, county, code },
        ip: request.ip,
      });
      return { school, user: user.rows[0] };
    });

    const token = await createSession(db, created.user.id, {
      ip: request.ip,
      userAgent: request.headers['user-agent'] || '',
    });
    const csrf = randomBytes(32).toString('hex');
    setAuthCookies(reply, token, csrf);
    return { user: publicUser(created.user), school: publicSchool(created.school), csrf };
  });

  app.post('/api/auth/login', limited, async (request, reply) => {
    const email = text(request.body?.email, 200).toLowerCase();
    const password = String(request.body?.password ?? '');
    if (!email || !password) bad('Enter your email and password.');

    const { rows } = await db.query('select * from users where lower(email) = lower($1) limit 1', [
      email,
    ]);
    const user = rows[0];

    if (!user) {
      await burnPasswordTime(password);
      throw new AppError(401, 'bad_credentials', 'Email or password is not correct.');
    }
    if (user.status !== 'active') {
      throw new AppError(403, 'disabled', 'This account is disabled. Ask the school admin.');
    }
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw new AppError(429, 'locked', 'Too many tries. Wait 15 minutes, then try again.');
    }

    const ok = await verifyPassword(password, user.password_hash);
    if (!ok) {
      await db.query(
        `update users set
           failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
           locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else locked_until end
         where id = $1`,
        [user.id]
      );
      throw new AppError(401, 'bad_credentials', 'Email or password is not correct.');
    }

    await db.query('update users set failed_logins = 0, locked_until = null where id = $1', [user.id]);
    const token = await createSession(db, user.id, {
      ip: request.ip,
      userAgent: request.headers['user-agent'] || '',
    });
    const csrf = randomBytes(32).toString('hex');
    setAuthCookies(reply, token, csrf);
    await audit(db, {
      schoolId: user.school_id,
      actorId: user.id,
      action: 'auth.login',
      table: 'users',
      rowId: user.id,
      ip: request.ip,
    });

    const school = await db.query('select * from schools where id = $1', [user.school_id]);
    return { user: publicUser(user), school: publicSchool(school.rows[0]), csrf };
  });
}

export async function sessionRoutes(app) {
  const db = app.db;

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies[sessionCookieName()];
    await destroySession(db, token);
    clearAuthCookies(reply);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'auth.logout',
      table: 'users',
      rowId: request.user.id,
      ip: request.ip,
    });
    return { ok: true };
  });

  app.get('/api/auth/me', async (request) => {
    const school = await db.query('select * from schools where id = $1', [request.user.schoolId]);
    return { user: request.user, school: publicSchool(school.rows[0]), csrf: request.cookies?.[csrfCookieName] || '' };
  });
}
