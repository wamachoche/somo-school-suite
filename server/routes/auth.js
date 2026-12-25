// Sign-in routes. Passwords are hashed with bcrypt before they touch the
// database, and the session lives in an HttpOnly cookie.
//
// Every write here, including login and register, needs a CSRF token and a
// request from the school's own site.
import { randomBytes } from 'node:crypto';
import { AppError, bad, conflict } from '../errors.js';
import {
  burnPasswordTime,
  clearAuthCookies,
  createSession,
  csrfCookieName,
  destroySession,
  hashPassword,
  hashToken,
  requireCsrf,
  revokeSessions,
  sessionCookieName,
  setAuthCookies,
  setCsrfCookie,
  verifyPassword,
} from '../auth.js';
import { checkOrigin, requireJson } from '../origin.js';
import { tx } from '../db.js';
import { seedSchool } from '../seed.js';
import { isEmailConfigured, sendEmail, getSender } from '../email.js';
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

const appBase = () =>
  (process.env.APP_URL || String(process.env.ALLOWED_ORIGIN || '').split(',')[0] || 'http://localhost:3000').replace(/\/$/, '');

// Email a new link to confirm the address. It never throws: a failed send
// leaves the account unverified and the person can ask for another link.
async function sendVerification(db, user) {
  try {
    await db.query('delete from auth_tokens where user_id = $1 and purpose = $2', [user.id, 'email_verify']);
    const raw = randomBytes(32).toString('hex');
    await db.query(
      `insert into auth_tokens (user_id, purpose, token_hash, expires_at)
       values ($1, 'email_verify', $2, now() + interval '24 hours')`,
      [user.id, hashToken(raw)]
    );
    const link = `${appBase()}/verify-email?token=${raw}`;
    const sent = await sendEmail({
      to: user.email,
      subject: 'Confirm your email for Somo School Suite',
      html: `<p>Welcome to Somo School Suite.</p><p><a href="${link}">Confirm your email address</a></p><p>This link expires in 24 hours. If you did not register, ignore this email.</p>`,
      text: `Confirm your email address: ${link}\n\nThis link expires in 24 hours.`,
    });
    return !sent.error;
  } catch {
    return false;
  }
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

// A login failure never says whether the email is registered. The server log
// keeps only a short hash of the email, never the address.
async function logLoginFailure(db, request, email, userId = null, schoolId = null) {
  request.log.warn(
    { event: 'login_failed', ip: request.ip, emailHash: hashToken(email).slice(0, 16) },
    'login failed'
  );
  if (!userId) return;
  await audit(db, {
    schoolId,
    actorId: userId,
    action: 'auth.login_failed',
    table: 'users',
    rowId: userId,
    ip: request.ip,
  }).catch(() => {});
}

export async function publicRoutes(app) {
  const db = app.db;
  // The tests raise the limit, so one file can try many sign-ins.
  const max = Number(process.env.LOGIN_RATE_MAX) || 10;
  const limited = { config: { rateLimit: { max, timeWindow: '1 minute' } } };

  // A token for the login and register forms. No session is needed. The limit
  // stops a script from filling the cookie jar with endless tokens.
  app.get(
    '/api/auth/csrf',
    { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const csrf = randomBytes(32).toString('hex');
      setCsrfCookie(reply, csrf);
      return { csrf };
    }
  );

  // A new school, its first admin, classes, subjects and terms.
  app.post(
    '/api/auth/register',
    {
      ...limited,
      preHandler: async (request) => {
        requireJson(request);
        requireCsrf(request);
        checkOrigin(request);
      },
    },
    async (request, reply) => {
      const body = request.body || {};
      const schoolName = requiredText(body.schoolName, 'school name', 120);
      const county = requiredText(body.county, 'county', 80);
      const email = cleanEmail(body.email);
      const password = cleanPassword(body.password);
      const hash = await hashPassword(password);
      // With email working, a new school admin must confirm the address first.
      const mustVerify = isEmailConfigured();

      const created = await tx(db, async (client) => {
        const taken = await client.query('select 1 from users where lower(email) = lower($1)', [email]);
        if (taken.rowCount) conflict('An account with that email already exists. Sign in instead.');
        const code = await uniqueCode(client, schoolName);
        const school = await seedSchool(client, { name: schoolName, county, code });
        const user = await client.query(
          `insert into users (school_id, email, password_hash, role, name, email_verified_at)
           values ($1, $2, $3, 'admin', $4, case when $5::boolean then null else now() end) returning *`,
          [school.id, email, hash, schoolName, mustVerify]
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

      if (mustVerify) {
        const emailSent = await sendVerification(db, created.user);
        return { needsVerification: true, emailSent, email: created.user.email };
      }

      const token = await createSession(db, created.user.id, {
        ip: request.ip,
        userAgent: request.headers['user-agent'] || '',
      });
      const csrf = randomBytes(32).toString('hex');
      setAuthCookies(reply, token, csrf);
      return { user: publicUser(created.user), school: publicSchool(created.school), csrf };
    }
  );

  app.post(
    '/api/auth/login',
    {
      ...limited,
      preHandler: async (request) => {
        requireJson(request);
        requireCsrf(request);
        checkOrigin(request);
      },
    },
    async (request, reply) => {
      const email = text(request.body?.email, 200).toLowerCase();
      const password = String(request.body?.password ?? '');
      if (!email || !password) bad('Enter your email and password.');

      const { rows } = await db.query('select * from users where lower(email) = lower($1) limit 1', [
        email,
      ]);
      const user = rows[0];

      if (!user) {
        await burnPasswordTime(password);
        await logLoginFailure(db, request, email);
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
        await logLoginFailure(db, request, email, user.id, user.school_id);
        throw new AppError(401, 'bad_credentials', 'Email or password is not correct.');
      }

      if (!user.email_verified_at) {
        throw new AppError(403, 'unverified', 'Confirm your email first. Use the link we sent you, or ask for a new one.');
      }

      await db.query('update users set failed_logins = 0, locked_until = null where id = $1', [user.id]);
      // A new sign-in ends every older session of this account. This rotates
      // the session identifier and stops a copied cookie from working on.
      await revokeSessions(db, user.id);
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
    }
  );

  // Ask for a password reset link. The answer is the same whether or not the
  // email is registered, so an attacker cannot learn which emails exist.
  app.post(
    '/api/auth/forgot-password',
    { ...limited },
    async (request) => {
      requireJson(request);
      requireCsrf(request);
      checkOrigin(request);
      const body = request.body || {};
      const email = cleanEmail(body.email);
      const { rows } = await db.query(
        'select id, email, status from users where lower(email) = lower($1) limit 1',
        [email]
      );
      const user = rows[0];
      if (user && user.status === 'active') {
        // Drop any older reset tokens for this user.
        await db.query('delete from auth_tokens where user_id = $1 and purpose = $2', [user.id, 'password_reset']);
        const raw = randomBytes(32).toString('hex');
        const hash = hashToken(raw);
        await db.query(
          `insert into auth_tokens (user_id, purpose, token_hash, expires_at)
           values ($1, 'password_reset', $2, now() + interval '1 hour')`,
          [user.id, hash]
        );
        if (isEmailConfigured()) {
          const link = `${appBase()}/reset-password?token=${raw}`;
          await sendEmail({
            to: user.email,
            subject: 'Reset your Somo password',
            html: `<p>You asked to reset your password.</p><p><a href="${link}">Choose a new password</a></p><p>This link expires in one hour. If you did not ask for this, ignore this email.</p>`,
            text: `Reset your password: ${link}\n\nThis link expires in one hour.`,
          });
        }
      }
      return { ok: true };
    }
  );

  // Confirm an email address with the link from the verification email.
  app.post('/api/auth/verify-email', { ...limited }, async (request) => {
    requireJson(request);
    requireCsrf(request);
    checkOrigin(request);
    const raw = String(request.body?.token || '').trim();
    if (!raw) bad('The link is missing.');
    const { rows } = await db.query(
      `select t.id, t.user_id, t.expires_at, t.used_at
         from auth_tokens t where t.token_hash = $1 and t.purpose = 'email_verify'`,
      [hashToken(raw)]
    );
    const row = rows[0];
    if (!row || row.used_at || new Date(row.expires_at) < new Date()) bad('This link is invalid or has expired.');
    await tx(db, async (client) => {
      await client.query('update users set email_verified_at = now() where id = $1 and email_verified_at is null', [row.user_id]);
      await client.query('update auth_tokens set used_at = now() where id = $1', [row.id]);
    });
    return { ok: true };
  });

  // Ask for a new verification link. The answer is the same for every email.
  app.post('/api/auth/resend-verification', { ...limited }, async (request) => {
    requireJson(request);
    requireCsrf(request);
    checkOrigin(request);
    const email = cleanEmail(request.body?.email);
    const { rows } = await db.query(
      'select id, email, status, email_verified_at from users where lower(email) = lower($1) limit 1',
      [email]
    );
    const user = rows[0];
    if (user && user.status === 'active' && !user.email_verified_at && isEmailConfigured()) {
      await sendVerification(db, user);
    }
    return { ok: true };
  });

  // Use a reset token to set a new password.
  app.post(
    '/api/auth/reset-password',
    { ...limited },
    async (request) => {
      requireJson(request);
      requireCsrf(request);
      checkOrigin(request);
      const body = request.body || {};
      const raw = String(body.token || '').trim();
      const password = cleanPassword(body.password);
      if (!raw) bad('The reset link is missing.');
      const hash = hashToken(raw);
      const { rows } = await db.query(
        `select t.id, t.user_id, t.expires_at, t.used_at, u.status
           from auth_tokens t join users u on u.id = t.user_id
          where t.token_hash = $1 and t.purpose in ('password_reset', 'invite')`,
        [hash]
      );
      const tokenRow = rows[0];
      if (!tokenRow || tokenRow.used_at || new Date(tokenRow.expires_at) < new Date() || tokenRow.status !== 'active') {
        bad('This reset link is invalid or has expired.');
      }
      const newHash = await hashPassword(password);
      await tx(db, async (client) => {
        // Opening the emailed link also proves the address is theirs.
        await client.query('update users set password_hash = $1, failed_logins = 0, locked_until = null, email_verified_at = coalesce(email_verified_at, now()) where id = $2', [newHash, tokenRow.user_id]);
        await client.query('update auth_tokens set used_at = now() where id = $1', [tokenRow.id]);
      });
      await revokeSessions(db, tokenRow.user_id);
      return { ok: true };
    }
  );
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

  // Change the password of the signed-in account. Every old session ends,
  // then this browser gets a fresh one.
  app.post('/api/auth/password', async (request, reply) => {
    const body = request.body || {};
    const current = String(body.currentPassword ?? '');
    const next = cleanPassword(body.password);
    if (current === next) bad('Choose a password you have not used here before.', 'same_password');

    const { rows } = await db.query('select password_hash from users where id = $1', [
      request.user.id,
    ]);
    if (!rows.length) {
      throw new AppError(401, 'not_signed_in', 'Sign in again to continue.');
    }
    const ok = await verifyPassword(current, rows[0].password_hash);
    if (!ok) throw new AppError(403, 'bad_password', 'The current password is not correct.');

    const hash = await hashPassword(next);
    await db.query(
      'update users set password_hash = $1, failed_logins = 0, locked_until = null where id = $2',
      [hash, request.user.id]
    );
    await revokeSessions(db, request.user.id);
    const token = await createSession(db, request.user.id, {
      ip: request.ip,
      userAgent: request.headers['user-agent'] || '',
    });
    const csrf = randomBytes(32).toString('hex');
    setAuthCookies(reply, token, csrf);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'auth.password_change',
      table: 'users',
      rowId: request.user.id,
      ip: request.ip,
    });
    return { ok: true, csrf };
  });

  app.get('/api/auth/me', async (request) => {
    const school = await db.query('select * from schools where id = $1', [request.user.schoolId]);
    return {
      user: request.user,
      school: publicSchool(school.rows[0]),
      csrf: request.cookies?.[csrfCookieName] || '',
    };
  });
}
