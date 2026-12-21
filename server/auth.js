// Accounts, passwords and sessions.
//
// Passwords are stored only as a bcrypt hash (cost 12). A session is a random
// token in an HttpOnly cookie. The database holds only a SHA-256 of the token,
// so a copy of the database cannot be used to sign in.
//
// A session ends at expires_at (8 hours after sign-in) or after 30 minutes
// without a request, whichever comes first. Signing in again, changing the
// password or signing out ends the old session row.
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from './errors.js';

const BCRYPT_ROUNDS = 12;
const SESSION_HOURS = 8;
const SESSION_IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES) || 30;
const isProduction = () => process.env.NODE_ENV === 'production';

// __Host- needs HTTPS, so the local server uses a plain name.
export const sessionCookieName = () => (isProduction() ? '__Host-somo' : 'somo_session');
export const csrfCookieName = 'somo_csrf';
export const sessionSeconds = SESSION_HOURS * 3600;
export const sessionIdleSeconds = SESSION_IDLE_MINUTES * 60;

export const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);
export const verifyPassword = (password, hash) => bcrypt.compare(password, hash);

// A fixed hash, so a login for an unknown email takes the same time as a login
// for a known email.
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEeO7Zf5Vn4hU8f8N5w0m4mQ1w7VbXq0u3y';

export async function burnPasswordTime(password) {
  await bcrypt.compare(String(password), DUMMY_HASH).catch(() => {});
}

export function newToken() {
  return randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function sameToken(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function cookieBase() {
  const secure = isProduction();
  // Cross-site hosting (site and API on different domains) needs 'none'.
  const sameSite = isProduction() ? 'none' : 'lax';
  return { secure, sameSite, path: '/' };
}

// A CSRF token before sign-in, so login and register also need one.
export function setCsrfCookie(reply, csrf, maxAge = 3600) {
  reply.setCookie(csrfCookieName, csrf, {
    ...cookieBase(),
    httpOnly: false,
    maxAge,
  });
}

export function setAuthCookies(reply, token, csrf) {
  const base = cookieBase();
  reply.setCookie(sessionCookieName(), token, {
    ...base,
    httpOnly: true,
    maxAge: sessionSeconds,
  });
  reply.setCookie(csrfCookieName, csrf, {
    ...base,
    httpOnly: false,
    maxAge: sessionSeconds,
  });
}

export function clearAuthCookies(reply) {
  const base = { ...cookieBase(), maxAge: 0 };
  reply.clearCookie(sessionCookieName(), { ...base, httpOnly: true });
  reply.clearCookie(csrfCookieName, { ...base, httpOnly: false });
}

// Write one session row and return the raw token for the cookie.
export async function createSession(db, userId, { ip = '', userAgent = '' } = {}) {
  const token = newToken();
  await db.query(
    `insert into sessions (user_id, token_hash, expires_at, last_seen_at, ip, user_agent)
     values ($1, $2, now() + ($3 || ' hours')::interval, now(), $4, $5)`,
    [userId, hashToken(token), String(SESSION_HOURS), String(ip).slice(0, 90), String(userAgent).slice(0, 200)]
  );
  // Tidy old rows now and then, so the table does not grow without end.
  await db.query('delete from sessions where expires_at < now()').catch(() => {});
  return token;
}

export async function destroySession(db, token) {
  if (!token) return;
  await db.query('delete from sessions where token_hash = $1', [hashToken(token)]);
}

// End every session of one user. Used on a new sign-in and on a password change.
export async function revokeSessions(db, userId) {
  if (!userId) return;
  await db.query('delete from sessions where user_id = $1', [userId]);
}

// Returns the signed-in user, or null.
export async function userFromToken(db, token) {
  if (!token) return null;
  const { rows } = await db.query(
    `select u.id, u.school_id, u.email, u.name, u.role, u.status, u.learner_id,
            s.id as session_id
       from sessions s
       join users u on u.id = s.user_id
      where s.token_hash = $1
        and s.expires_at > now()
        and s.last_seen_at > now() - ($2 || ' minutes')::interval
        and u.status = 'active'
      limit 1`,
    [hashToken(token), String(SESSION_IDLE_MINUTES)]
  );
  if (!rows.length) return null;
  // Keep the idle window open while the user is active.
  await db.query('update sessions set last_seen_at = now() where id = $1', [rows[0].session_id]).catch(() => {});
  return {
    id: rows[0].id,
    schoolId: rows[0].school_id,
    email: rows[0].email,
    name: rows[0].name,
    role: rows[0].role,
    learnerId: rows[0].learner_id,
    sessionId: rows[0].session_id,
  };
}

// The links that server/access.js needs: classes for a teacher, learners for a
// parent or learner account.
export async function loadLinks(db, user) {
  if (user.role === 'teacher') {
    const { rows } = await db.query(
      'select class_id, subject from staff_classes where user_id = $1',
      [user.id]
    );
    return {
      classIds: [...new Set(rows.map((r) => r.class_id))],
      learnerIds: [],
      marks: rows.map((r) => ({ classId: r.class_id, subject: r.subject })),
    };
  }
  if (user.role === 'parent') {
    const { rows } = await db.query(
      `select gl.learner_id
         from guardian_learners gl
         join guardians g on g.id = gl.guardian_id
        where g.user_id = $1`,
      [user.id]
    );
    return { classIds: [], learnerIds: rows.map((r) => r.learner_id), marks: [] };
  }
  if (user.role === 'student') {
    return {
      classIds: [],
      learnerIds: user.learnerId ? [user.learnerId] : [],
      marks: [],
    };
  }
  return { classIds: [], learnerIds: [], marks: [] };
}

export function requireCsrf(request) {
  const header = request.headers['x-csrf-token'];
  const cookie = request.cookies?.[csrfCookieName];
  if (!cookie || !header || !sameToken(header, cookie)) {
    throw new AppError(403, 'csrf', 'Reload the page and try again.');
  }
}
