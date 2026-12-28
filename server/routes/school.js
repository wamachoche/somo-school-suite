// School data, notices and the audit log.
import {
  assertAnnouncementRead,
  assertAnnouncementWrite,
  assertArea,
  assertAuditLogRead,
} from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { announcementDto, learnerDto } from '../dto.js';
import { isUuid, loadLearner } from '../rows.js';
import { requiredText, text } from '../util.js';
import { cacheGet, cacheSet, cacheInvalidatePrefix } from '../cache.js';
import { cleanAdmPrefix } from '../../src/lib/rules.js';

const AUDIENCES = ['All', 'Learners & Parents', 'Parents', 'Teachers'];

async function myLearners(db, user, links) {
  const ids =
    user.role === 'student'
      ? user.learnerId
        ? [user.learnerId]
        : []
      : links?.learnerIds || [];
  if (!ids.length) return [];
  const rows = await db.query(
    'select l.* from learners l where l.id = any($1::uuid[]) and l.school_id = $2 and l.deleted_at is null',
    [ids, user.schoolId]
  );
  return rows.rows.map(learnerDto);
}

export default async function schoolRoutes(app) {
  const db = app.db;

  // Everything a page needs after sign-in, in one request.
  app.get('/api/bootstrap', async (request) => {
    assertArea(request.user, 'overview');
    const cacheKey = `bootstrap:ref:${request.user.schoolId}`;
    let ref = cacheGet(cacheKey);
    if (!ref) {
      const [school, classes, subjects, terms] = await Promise.all([
        db.query('select * from schools where id = $1', [request.user.schoolId]),
        db.query('select * from classes where school_id = $1 order by name', [request.user.schoolId]),
        db.query('select * from subjects where school_id = $1 order by name', [request.user.schoolId]),
        db.query('select * from terms where school_id = $1 order by year, label', [request.user.schoolId]),
      ]);

      const current = terms.rows.find((t) => t.is_current) || terms.rows[terms.rows.length - 1];
      const byClass = new Map();
      for (const subject of subjects.rows) {
        if (!byClass.has(subject.class_id)) byClass.set(subject.class_id, []);
        byClass.get(subject.class_id).push({ id: subject.id, name: subject.name, isExtra: subject.is_extra });
      }
      ref = {
        school: {
          id: school.rows[0].id,
          name: school.rows[0].name,
          code: school.rows[0].code,
          county: school.rows[0].county,
          admPrefix: school.rows[0].adm_prefix || 'SOM',
        },
        currentTerm: current ? { id: current.id, label: current.label, year: current.year } : null,
        classes: classes.rows.map((c) => ({
          id: c.id,
          name: c.name,
          level: c.level,
          curriculum: c.curriculum,
          subjects: byClass.get(c.id) || [],
        })),
        terms: terms.rows.map((t) => ({ id: t.id, label: t.label, year: t.year, isCurrent: t.is_current })),
      };
      cacheSet(cacheKey, ref, 60_000);
    }

    return {
      ...ref,
      user: request.user,
      myLearners: await myLearners(db, request.user, request.links),
    };
  });

  // The letters at the front of new admission numbers. Numbers already given out
  // are never changed. Only a school admin may change it.
  app.put('/api/school/admission-prefix', async (request) => {
    assertArea(request.user, 'overview');
    if (!['super_admin', 'school_admin', 'admin'].includes(request.user.role)) {
      throw new AppError(403, 'area_denied', 'Only a school admin can change the admission prefix.');
    }
    const prefix = cleanAdmPrefix(request.body?.prefix);
    if (!prefix) bad('Use 2 to 6 capital letters or digits, starting with a letter, for example NGO.');
    const old = await db.query('select adm_prefix from schools where id = $1', [request.user.schoolId]);
    await db.query('update schools set adm_prefix = $1 where id = $2', [prefix, request.user.schoolId]);
    cacheInvalidatePrefix(`bootstrap:ref:${request.user.schoolId}`);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'school.admission_prefix',
      table: 'schools',
      rowId: request.user.schoolId,
      before: { prefix: old.rows[0]?.adm_prefix },
      after: { prefix },
    });
    return { prefix };
  });

  app.get('/api/announcements', async (request) => {
    const rows = await db.query(
      `select * from announcements
        where school_id = $1
        order by posted_at desc
        limit 100`,
      [request.user.schoolId]
    );
    // A notice the role may not see is left out, not refused.
    const visible = rows.rows.filter((row) => {
      try {
        assertAnnouncementRead(request.user, {
          schoolId: row.school_id,
          audience: row.audience,
        });
        return true;
      } catch {
        return false;
      }
    });
    return { announcements: visible.map(announcementDto) };
  });

  app.post('/api/announcements', async (request) => {
    assertAnnouncementWrite(request.user, { schoolId: request.user.schoolId });
    const body = request.body || {};
    const title = requiredText(body.title, 'notice title', 140);
    const message = requiredText(body.body, 'notice text', 2000);
    const audience = AUDIENCES.includes(body.audience) ? body.audience : 'All';

    const created = await db.query(
      `insert into announcements (school_id, title, body, audience, posted_by)
       values ($1, $2, $3, $4, $5) returning *`,
      [request.user.schoolId, title, message, audience, request.user.id]
    );
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'announcement.create',
      table: 'announcements',
      rowId: created.rows[0].id,
      after: { title, audience },
      ip: request.ip,
    });
    return { announcement: announcementDto(created.rows[0]) };
  });

  app.delete('/api/announcements/:id', async (request) => {
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from announcements where id = $1 and school_id = $2', [
      request.params.id,
      request.user.schoolId,
    ]);
    if (!found.rowCount) notFound();
    assertAnnouncementWrite(request.user, {
      schoolId: found.rows[0].school_id,
      audience: found.rows[0].audience,
    });
    await db.query('delete from announcements where id = $1 and school_id = $2', [
      request.params.id,
      request.user.schoolId,
    ]);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'announcement.delete',
      table: 'announcements',
      rowId: request.params.id,
      before: announcementDto(found.rows[0]),
      ip: request.ip,
    });
    return { ok: true };
  });

  // Login-abuse monitoring for the school admin. Counts only, no addresses,
  // so a stolen response never lists which emails exist.
  app.get('/api/security/summary', async (request) => {
    assertAuditLogRead(request.user);
    const rows = await db.query(
      `select action, count(*)::int as n
         from audit_log
        where school_id = $1
          and at > now() - interval '24 hours'
          and action in ('auth.login', 'auth.login_failed', 'auth.password_change')
        group by action`,
      [request.user.schoolId]
    );
    const counts = Object.fromEntries(rows.rows.map((r) => [r.action, r.n]));
    return {
      window: '24 hours',
      logins: counts['auth.login'] || 0,
      failedLogins: counts['auth.login_failed'] || 0,
      passwordChanges: counts['auth.password_change'] || 0,
    };
  });

  app.get('/api/audit', async (request) => {
    assertAuditLogRead(request.user);
    const limit = Math.min(200, Math.max(1, Number(request.query?.limit) || 50));
    const rows = await db.query(
      `select a.*, u.email as actor_email
         from audit_log a left join users u on u.id = a.actor_id
        where a.school_id = $1
        order by a.at desc, a.id desc
        limit ${limit}`,
      [request.user.schoolId]
    );
    return {
      entries: rows.rows.map((r) => ({
        id: r.id,
        action: r.action,
        table: r.table_name,
        rowId: r.row_id,
        actor: r.actor_email,
        at: r.at,
        before: r.before,
        after: r.after,
      })),
    };
  });
}
