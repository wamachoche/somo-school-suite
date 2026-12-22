// Learning areas (subjects). An admin may change any class. A teacher may
// change only a class they are assigned to.
import { assertArea } from '../access.js';
import { AppError, bad, conflict, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { canManage } from '../../src/lib/rules.js';
import { isUuid } from '../rows.js';
import { requiredText } from '../util.js';
import { cacheInvalidatePrefix } from '../cache.js';

function hidden() {
  throw new AppError(404, 'not_found', 'That record is not available to you.');
}

async function assertClassWrite(db, user, classId) {
  assertArea(user, 'academics');
  if (canManage(user.role)) return;
  if (user.role !== 'teacher') {
    throw new AppError(403, 'area_denied', 'Only a school admin or the class teacher can change learning areas.');
  }
  // A class that is not assigned to this teacher is hidden, not refused.
  const link = await db.query(
    'select 1 from staff_classes where user_id = $1 and class_id = $2 limit 1',
    [user.id, classId]
  );
  if (!link.rowCount) hidden();
}

export default async function subjectRoutes(app) {
  const db = app.db;

  app.post('/api/subjects', async (request) => {
    const user = request.user;
    assertArea(user, 'academics');
    const body = request.body || {};
    if (!isUuid(body.classId)) bad('Choose a class.');
    await assertClassWrite(db, user, body.classId);
    const cls = await db.query(
      'select id from classes where id = $1 and school_id = $2',
      [body.classId, request.user.schoolId]
    );
    if (!cls.rowCount) notFound('That class is not in your school.');
    const name = requiredText(body.name, 'learning area', 120);
    const isExtra = body.isExtra !== false;

    let created;
    try {
      created = await db.query(
        `insert into subjects (school_id, class_id, name, is_extra)
         values ($1, $2, $3, $4) returning *`,
        [request.user.schoolId, body.classId, name, isExtra]
      );
    } catch (error) {
      if (error.code === '23505') {
        throw new AppError(409, 'conflict', 'That learning area already exists in this class.');
      }
      throw error;
    }

    cacheInvalidatePrefix(`bootstrap:ref:${request.user.schoolId}`);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'subject.create',
      table: 'subjects',
      rowId: created.rows[0].id,
      after: { classId: body.classId, name, isExtra },
      ip: request.ip,
    });

    return {
      subject: {
        id: created.rows[0].id,
        name: created.rows[0].name,
        classId: created.rows[0].class_id,
        isExtra: created.rows[0].is_extra,
      },
    };
  });

  app.delete('/api/subjects/:id', async (request) => {
    const user = request.user;
    assertArea(user, 'academics');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query(
      'select * from subjects where id = $1 and school_id = $2',
      [request.params.id, user.schoolId]
    );
    if (!found.rowCount) notFound();
    await assertClassWrite(db, user, found.rows[0].class_id);
    if (!found.rows[0].is_extra) {
      throw new AppError(400, 'bad_request', 'Standard learning areas cannot be removed.');
    }
    await db.query('delete from subjects where id = $1 and school_id = $2', [
      request.params.id,
      request.user.schoolId,
    ]);
    cacheInvalidatePrefix(`bootstrap:ref:${request.user.schoolId}`);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'subject.delete',
      table: 'subjects',
      rowId: request.params.id,
      before: { name: found.rows[0].name, classId: found.rows[0].class_id },
      ip: request.ip,
    });
    return { ok: true };
  });
}