// Which classes (and learning areas) each teacher may work with.
import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { tx } from '../db.js';
import { canManage } from '../../src/lib/rules.js';

function managerOnly(user) {
  assertArea(user, 'settings');
  if (!canManage(user.role)) {
    throw new AppError(403, 'area_denied', 'Only a school admin can assign teachers to classes.');
  }
}

export default async function teachingRoutes(app) {
  const db = app.db;

  app.get('/api/teaching', async (request) => {
    managerOnly(request.user);
    const schoolId = request.user.schoolId;
    const [teachers, links] = await Promise.all([
      db.query(
        `select id, name, email from users
          where school_id = $1 and role = 'teacher' and status = 'active' order by name`,
        [schoolId]
      ),
      db.query(
        `select sc.user_id, sc.class_id, sc.subject
           from staff_classes sc join classes c on c.id = sc.class_id
          where c.school_id = $1`,
        [schoolId]
      ),
    ]);
    return {
      teachers: teachers.rows.map((t) => ({
        id: t.id,
        name: t.name || t.email,
        email: t.email,
        assignments: links.rows
          .filter((l) => l.user_id === t.id)
          .map((l) => ({ classId: l.class_id, subject: l.subject })),
      })),
    };
  });

  // Replaces the teacher's whole list: [{ classId, subject }], subject '*' = whole class.
  app.put('/api/teaching/:userId', async (request) => {
    managerOnly(request.user);
    const schoolId = request.user.schoolId;
    const userId = request.params.userId;
    if (!isUuid(userId)) bad('Choose a teacher.');
    const body = request.body || {};
    if (!Array.isArray(body.assignments)) bad('Send the list of assignments.');
    if (body.assignments.length > 400) bad('That is too many assignments.');

    const teacher = await db.query(
      `select id from users where id = $1 and school_id = $2 and role = 'teacher'`,
      [userId, schoolId]
    );
    if (!teacher.rowCount) notFound('That teacher is not in your school.');

    const [classes, subjects] = await Promise.all([
      db.query('select id from classes where school_id = $1', [schoolId]),
      db.query('select class_id, name from subjects where school_id = $1', [schoolId]),
    ]);
    const classIds = new Set(classes.rows.map((c) => c.id));
    const known = new Set(subjects.rows.map((s) => `${s.class_id}|${s.name}`));

    const seen = new Set();
    const clean = [];
    for (const a of body.assignments) {
      const classId = a?.classId;
      const subject = String(a?.subject ?? '*').trim() || '*';
      if (!isUuid(classId) || !classIds.has(classId)) bad('One of the classes is not in your school.');
      if (subject !== '*' && !known.has(`${classId}|${subject}`)) bad(`"${subject}" is not a learning area in that class.`);
      const key = `${classId}|${subject}`;
      if (seen.has(key)) continue;
      seen.add(key);
      clean.push({ classId, subject });
    }
    // A whole-class assignment already covers its subjects.
    const whole = new Set(clean.filter((a) => a.subject === '*').map((a) => a.classId));
    const final = clean.filter((a) => a.subject === '*' || !whole.has(a.classId));

    const before = await db.query('select class_id, subject from staff_classes where user_id = $1', [userId]);
    await tx(db, async (client) => {
      await client.query('delete from staff_classes where user_id = $1', [userId]);
      for (const a of final) {
        await client.query(
          'insert into staff_classes (user_id, class_id, subject) values ($1, $2, $3)',
          [userId, a.classId, a.subject]
        );
      }
    });
    await audit(db, {
      schoolId,
      actorId: request.user.id,
      action: 'teaching.assign',
      table: 'staff_classes',
      rowId: userId,
      before: before.rows,
      after: final,
      ip: request.ip,
    });
    return { ok: true, assignments: final };
  });
}
