import { assertArea } from '../access.js';
import { AppError, bad, conflict, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { hashPassword, hashToken, revokeSessions } from '../auth.js';
import { assertCanAssignRole, assertCanModifyAccount, escapeHtml, removesManager } from '../safety.js';
import { isEmailConfigured, sendEmail } from '../email.js';
import { tx } from '../db.js';
import { requiredText, text } from '../util.js';
import { randomBytes } from 'node:crypto';
import { ROLES } from '../../src/lib/rules.js';
import { canManage } from '../../src/lib/rules.js';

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
function cleanRole(raw) {
  const role = text(raw, 40);
  if (!ROLES.includes(role)) bad('Choose a valid role.');
  return role;
}

// A school must always keep one active admin, or nobody can manage it.
async function assertNotLastManager(db, schoolId, userId) {
  const { rows } = await db.query(
    `select count(*)::int as n from users
      where school_id = $1 and id <> $2 and status = 'active'
        and role in ('super_admin', 'school_admin', 'admin')`,
    [schoolId, userId]
  );
  if (!rows[0].n) bad('Keep at least one active school admin.');
}

export default async function userRoutes(app) {
  const db = app.db;

  function adminOnly(user) {
    assertArea(user, 'settings');
    if (!canManage(user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can manage user accounts.');
  }

  app.get('/api/users', async (request) => {
    adminOnly(request.user);
    const { rows } = await db.query(
      `select u.id, u.email, u.name, u.role, u.status, u.learner_id, u.created_at,
              l.name as learner_name
         from users u
         left join learners l on l.id = u.learner_id
        where u.school_id = $1
        order by u.created_at desc, u.email`,
      [request.user.schoolId]
    );
    return {
      users: rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        role: r.role,
        status: r.status,
        learnerId: r.learner_id,
        learnerName: r.learner_name,
        createdAt: r.created_at,
      })),
    };
  });

  app.post('/api/users', async (request) => {
    adminOnly(request.user);
    const body = request.body || {};
    const email = cleanEmail(body.email);
    const password = cleanPassword(body.password);
    const role = cleanRole(body.role);
    assertCanAssignRole(request.user.role, role);
    const name = requiredText(body.name || email.split('@')[0], 'name', 120);
    const learnerId = body.learnerId ? String(body.learnerId) : null;
    if (learnerId && !isUuid(learnerId)) bad('Choose a learner.');

    // A learner link is optional but, when given, must belong to this school.
    if (learnerId) {
      const learner = await db.query(
        'select id from learners where id = $1 and school_id = $2 and deleted_at is null',
        [learnerId, request.user.schoolId]
      );
      if (!learner.rowCount) notFound();
    }

    const hash = await hashPassword(password);

    const created = await tx(db, async (client) => {
      const taken = await client.query('select 1 from users where lower(email) = lower($1)', [email]);
      if (taken.rowCount) conflict('An account with that email already exists.');

      const user = await client.query(
        `insert into users (school_id, email, password_hash, role, name, learner_id)
         values ($1, $2, $3, $4, $5, $6) returning *`,
        [request.user.schoolId, email, hash, role, name, learnerId]
      );

      // A parent account may be linked to a learner through the guardian
      // tables, so the parent portal can see that child.
      if (role === 'parent' && learnerId) {
        const guardian = await client.query(
          'insert into guardians (school_id, user_id) values ($1, $2) on conflict (user_id) do nothing returning id',
          [request.user.schoolId, user.rows[0].id]
        );
        let guardianId = guardian.rows[0]?.id;
        if (!guardianId) {
          const existing = await client.query('select id from guardians where user_id = $1', [user.rows[0].id]);
          guardianId = existing.rows[0]?.id;
        }
        if (guardianId) {
          await client.query(
            'insert into guardian_learners (guardian_id, learner_id) values ($1, $2) on conflict do nothing',
            [guardianId, learnerId]
          );
        }
      }

      await audit(client, {
        schoolId: request.user.schoolId,
        actorId: request.user.id,
        action: 'user.create',
        table: 'users',
        rowId: user.rows[0].id,
        after: { email, role, name, learnerId },
        ip: request.ip,
      });

      return user.rows[0];
    });

    return { user: publicUser(created) };
  });

  // Invite a new user by email. No password is set; the invite link lets
  // them choose one. Admins only.
  app.post('/api/users/invite', async (request) => {
    adminOnly(request.user);
    const body = request.body || {};
    const email = cleanEmail(body.email);
    const role = cleanRole(body.role);
    assertCanAssignRole(request.user.role, role);
    const name = requiredText(body.name || email.split('@')[0], 'name', 120);
    const learnerId = body.learnerId ? String(body.learnerId) : null;
    if (learnerId && !isUuid(learnerId)) bad('Choose a learner.');
    if (learnerId) {
      const learner = await db.query(
        'select id from learners where id = $1 and school_id = $2 and deleted_at is null',
        [learnerId, request.user.schoolId]
      );
      if (!learner.rowCount) notFound();
    }

    const placeholder = await hashPassword(randomBytes(24).toString('hex'));
    const created = await tx(db, async (client) => {
      const taken = await client.query('select 1 from users where lower(email) = lower($1)', [email]);
      if (taken.rowCount) conflict('An account with that email already exists.');

      const user = await client.query(
        `insert into users (school_id, email, password_hash, role, name, learner_id)
         values ($1, $2, $3, $4, $5, $6) returning *`,
        [request.user.schoolId, email, placeholder, role, name, learnerId]
      );

      if (role === 'parent' && learnerId) {
        const guardian = await client.query(
          'insert into guardians (school_id, user_id) values ($1, $2) on conflict (user_id) do nothing returning id',
          [request.user.schoolId, user.rows[0].id]
        );
        let guardianId = guardian.rows[0]?.id;
        if (!guardianId) {
          const existing = await client.query('select id from guardians where user_id = $1', [user.rows[0].id]);
          guardianId = existing.rows[0]?.id;
        }
        if (guardianId) {
          await client.query(
            'insert into guardian_learners (guardian_id, learner_id) values ($1, $2) on conflict do nothing',
            [guardianId, learnerId]
          );
        }
      }

      // Drop older invite tokens for this user.
      await client.query('delete from auth_tokens where user_id = $1 and purpose = $2', [user.rows[0].id, 'invite']);
      const raw = randomBytes(32).toString('hex');
      await client.query(
        `insert into auth_tokens (user_id, purpose, token_hash, expires_at)
         values ($1, 'invite', $2, now() + interval '7 days')`,
        [user.rows[0].id, hashToken(raw)]
      );

      await audit(client, {
        schoolId: request.user.schoolId,
        actorId: request.user.id,
        action: 'user.invite',
        table: 'users',
        rowId: user.rows[0].id,
        after: { email, role, name, learnerId },
        ip: request.ip,
      });

      return { user: user.rows[0], token: raw };
    });

    if (isEmailConfigured()) {
      const base = (process.env.APP_URL || String(process.env.ALLOWED_ORIGIN || '').split(',')[0] || 'http://localhost:3000').replace(/\/$/, '');
      const link = `${base}/reset-password?token=${created.token}`;
      await sendEmail({
        to: email,
        subject: 'You are invited to Somo School Suite',
        html: `<p>You have been invited to ${escapeHtml(name || 'Somo School Suite')}.</p><p><a href="${link}">Set your password and sign in</a></p><p>This link expires in 7 days.</p>`,
        text: `You are invited. Set your password: ${link}\n\nExpires in 7 days.`,
      });
    }

    return { user: publicUser(created.user), invited: true, emailSent: isEmailConfigured() };
  });

  // Admin sends a password reset link to a user.
  app.post('/api/users/:id/reset-password', async (request) => {
    adminOnly(request.user);
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from users where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    const target = found.rows[0];
    assertCanModifyAccount(request.user.role, target.role);
    if (target.status !== 'active') bad('That account is disabled.');

    await db.query('delete from auth_tokens where user_id = $1 and purpose = $2', [target.id, 'password_reset']);
    const raw = randomBytes(32).toString('hex');
    await db.query(
      `insert into auth_tokens (user_id, purpose, token_hash, expires_at)
       values ($1, 'password_reset', $2, now() + interval '1 hour')`,
      [target.id, hashToken(raw)]
    );

    let emailSent = false;
    if (isEmailConfigured()) {
      const base = (process.env.APP_URL || String(process.env.ALLOWED_ORIGIN || '').split(',')[0] || 'http://localhost:3000').replace(/\/$/, '');
      const link = `${base}/reset-password?token=${raw}`;
      const result = await sendEmail({
        to: target.email,
        subject: 'Reset your Somo password',
        html: `<p>An administrator asked to reset your password.</p><p><a href="${link}">Choose a new password</a></p><p>This link expires in one hour.</p>`,
        text: `Reset your password: ${link}\n\nExpires in one hour.`,
      });
      emailSent = !result.error;
    }

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'user.reset_password',
      table: 'users',
      rowId: target.id,
      ip: request.ip,
    });

    return { ok: true, emailSent };
  });

  app.patch('/api/users/:id', async (request) => {
    adminOnly(request.user);
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from users where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();

    const current = found.rows[0];
    assertCanModifyAccount(request.user.role, current.role);

    const body = request.body || {};
    const changes = {};
    if (body.name !== undefined) changes.name = requiredText(body.name, 'name', 120);
    if (body.role !== undefined) {
      changes.role = cleanRole(body.role);
      assertCanAssignRole(request.user.role, changes.role);
    }
    if (body.status !== undefined) {
      if (!['active', 'disabled'].includes(body.status)) bad('Choose active or disabled.');
      changes.status = body.status;
    }
    if (body.learnerId !== undefined) {
      const lid = body.learnerId ? String(body.learnerId) : null;
      if (lid && !isUuid(lid)) bad('Choose a learner.');
      if (lid) {
        const learner = await db.query('select id from learners where id = $1 and school_id = $2 and deleted_at is null', [lid, request.user.schoolId]);
        if (!learner.rowCount) notFound();
      }
      changes.learner_id = lid;
    }
    if (body.password !== undefined && String(body.password).trim()) {
      changes.password_hash = await hashPassword(cleanPassword(body.password));
    }
    if (!Object.keys(changes).length) bad('There is nothing to change.');

    // Prevent disabling your own account, or changing your own role.
    if (request.params.id === request.user.id && changes.status === 'disabled') {
      bad('You cannot disable your own account.');
    }
    if (request.params.id === request.user.id && changes.role && changes.role !== current.role) {
      bad('You cannot change your own role.');
    }
    if (removesManager(current.role, changes.role, changes.status)) {
      await assertNotLastManager(db, request.user.schoolId, request.params.id);
    }

    const fields = Object.keys(changes);
    const values = fields.map((f) => changes[f]);
    const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const updated = await db.query(
      `update users set ${sets} where id = $1 and school_id = $${fields.length + 2} returning *`,
      [request.params.id, ...values, request.user.schoolId]
    );
    if (!updated.rowCount) notFound();
    // A new password, role or status must take effect at once, so end every
    // session the account already has.
    if (changes.password_hash || changes.role || changes.status) {
      await revokeSessions(db, request.params.id);
    }

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'user.update',
      table: 'users',
      rowId: request.params.id,
      before: publicUser(found.rows[0]),
      after: changes,
      ip: request.ip,
    });

    return { user: publicUser(updated.rows[0]) };
  });

  app.delete('/api/users/:id', async (request) => {
    adminOnly(request.user);
    if (!isUuid(request.params.id)) notFound();
    if (request.params.id === request.user.id) bad('You cannot remove your own account.');
    const found = await db.query('select * from users where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    assertCanModifyAccount(request.user.role, found.rows[0].role);
    if (removesManager(found.rows[0].role, undefined, 'disabled')) {
      await assertNotLastManager(db, request.user.schoolId, request.params.id);
    }
    // Disable rather than hard-delete, so audit history stays readable.
    await db.query("update users set status = 'disabled' where id = $1 and school_id = $2", [request.params.id, request.user.schoolId]);
    await revokeSessions(db, request.params.id);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'user.disable',
      table: 'users',
      rowId: request.params.id,
      before: publicUser(found.rows[0]),
      ip: request.ip,
    });
    return { ok: true };
  });
}

function publicUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    schoolId: row.school_id,
    learnerId: row.learner_id,
    status: row.status,
  };
}
