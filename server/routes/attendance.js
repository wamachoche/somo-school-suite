import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { optionalDate, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';
import { isEmailConfigured, sendEmail } from '../email.js';
import { isSmsConfigured, sendSms } from '../sms.js';
import { assertStaffRole, escapeHtml } from '../safety.js';

// A teacher works with their own classes only. A parent or learner sees only
// their own linked learner. Other staff roles see the whole school.
function mayUseClass(request, classId) {
  if (request.user.role !== 'teacher') return true;
  return (request.links?.classIds || []).includes(classId);
}

function mayViewLearner(request, learner) {
  const role = request.user.role;
  if (role === 'parent' || role === 'student') {
    return (request.links?.learnerIds || []).includes(learner.id);
  }
  return mayUseClass(request, learner.class_id);
}

const STATUSES = ['present', 'absent', 'late', 'excused'];

export default async function attendanceRoutes(app) {
  const db = app.db;

  // Student register for a class on a date.
  app.get('/api/attendance/students', async (request) => {
    assertArea(request.user, 'attendance');
    assertStaffRole(request.user.role, 'Only school staff can open a class register.');
    const { classId, date } = request.query || {};
    if (!isUuid(classId)) bad('Choose a class.');
    if (!mayUseClass(request, classId)) notFound();
    const onDate = optionalDate(date, 'date') || new Date().toISOString().slice(0, 10);
    // learners in the class
    const learners = await db.query(
      `select l.id, l.name, l.adm from learners l
        where l.class_id = $1 and l.school_id = $2 and l.deleted_at is null
        order by l.name`,
      [classId, request.user.schoolId]
    );
    const records = await db.query(
      `select learner_id, status, note from student_attendance
        where school_id = $1 and on_date = $2 and learner_id = any($3::uuid[])`,
      [request.user.schoolId, onDate, learners.rows.map((r) => r.id)]
    );
    const byLearner = new Map(records.rows.map((r) => [r.learner_id, r]));
    return {
      date: onDate,
      classId,
      register: learners.rows.map((l) => ({
        learnerId: l.id,
        name: l.name,
        adm: l.adm,
        status: byLearner.get(l.id)?.status || null,
        note: byLearner.get(l.id)?.note || '',
      })),
    };
  });

  // Upsert one learner's status for a date.
  app.post('/api/attendance/students', async (request) => {
    assertArea(request.user, 'attendance');
    assertStaffRole(request.user.role, 'Only school staff can record attendance.');
    const body = request.body || {};
    if (!isUuid(body.learnerId)) bad('Choose a learner.');
    const onDate = optionalDate(body.date, 'date') || new Date().toISOString().slice(0, 10);
    if (!STATUSES.includes(body.status)) bad('Choose present, absent, late or excused.');
    const learner = await db.query(
      'select id, class_id from learners where id = $1 and school_id = $2 and deleted_at is null',
      [body.learnerId, request.user.schoolId]
    );
    if (!learner.rowCount || !mayUseClass(request, learner.rows[0].class_id)) notFound();

    const saved = await db.query(
      `insert into student_attendance (school_id, learner_id, on_date, status, note, recorded_by)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (learner_id, on_date)
       do update set status = excluded.status, note = excluded.note, recorded_by = excluded.recorded_by
       returning id`,
      [request.user.schoolId, body.learnerId, onDate, body.status, text(body.note, 200), request.user.id]
    );

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'attendance.student',
      table: 'student_attendance',
      rowId: saved.rows[0].id,
      after: { learnerId: body.learnerId, date: onDate, status: body.status },
      ip: request.ip,
    });

    return { ok: true, id: saved.rows[0].id };
  });

  // Bulk upsert: { date, records: [{learnerId, status, note}] }.
  app.post('/api/attendance/students/bulk', async (request) => {
    assertArea(request.user, 'attendance');
    const body = request.body || {};
    const onDate = optionalDate(body.date, 'date') || new Date().toISOString().slice(0, 10);
    assertStaffRole(request.user.role, 'Only school staff can record attendance.');
    const records = Array.isArray(body.records) ? body.records : [];
    if (!records.length) bad('Add at least one record.');
    if (records.length > 200) bad('Too many records at once.');

    // Batch the learner check and the upsert to avoid an N+1.
    const candidateIds = [...new Set(records.map((r) => r?.learnerId).filter(isUuid))];
    const valid = candidateIds.length
      ? new Set((await db.query(
          'select id, class_id from learners where school_id = $1 and id = any($2::uuid[]) and deleted_at is null',
          [request.user.schoolId, candidateIds]
        )).rows.filter((r) => mayUseClass(request, r.class_id)).map((r) => r.id))
      : new Set();
    const toInsert = records.filter((r) => isUuid(r?.learnerId) && STATUSES.includes(r?.status) && valid.has(r.learnerId));
    let saved = 0;
    if (toInsert.length) {
      const vals = [];
      const ph = toInsert.map((r, i) => {
        const b = i * 6;
        vals.push(request.user.schoolId, r.learnerId, onDate, r.status, text(r.note, 200), request.user.id);
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6})`;
      }).join(',');
      await db.query(
        `insert into student_attendance (school_id, learner_id, on_date, status, note, recorded_by)
         values ${ph}
         on conflict (learner_id, on_date)
         do update set status = excluded.status, note = excluded.note, recorded_by = excluded.recorded_by`,
        vals
      );
      saved = toInsert.length;
    }

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'attendance.student_bulk',
      table: 'student_attendance',
      rowId: onDate,
      after: { date: onDate, count: saved },
      ip: request.ip,
    });

    return { ok: true, saved };
  });

  // Summary for one learner over a date range.
  app.get('/api/attendance/students/summary', async (request) => {
    assertArea(request.user, 'attendance');
    const { learnerId, from, to } = request.query || {};
    if (!isUuid(learnerId)) bad('Choose a learner.');
    const learner = await db.query(
      'select id, class_id from learners where id = $1 and school_id = $2 and deleted_at is null',
      [learnerId, request.user.schoolId]
    );
    if (!learner.rowCount || !mayViewLearner(request, learner.rows[0])) notFound();
    const fromDate = optionalDate(from, 'from date') || '2000-01-01';
    const toDate = optionalDate(to, 'to date') || new Date().toISOString().slice(0, 10);
    const rows = await db.query(
      `select status, count(*)::int as n from student_attendance
        where school_id = $1 and learner_id = $2 and on_date between $3 and $4
        group by status`,
      [request.user.schoolId, learnerId, fromDate, toDate]
    );
    const counts = Object.fromEntries(rows.rows.map((r) => [r.status, r.n]));
    return {
      learnerId,
      from: fromDate,
      to: toDate,
      present: counts.present || 0,
      absent: counts.absent || 0,
      late: counts.late || 0,
      excused: counts.excused || 0,
      total: rows.rows.reduce((s, r) => s + r.n, 0),
    };
  });

  // Staff register for a date.
  app.get('/api/attendance/staff', async (request) => {
    assertArea(request.user, 'attendance');
    assertStaffRole(request.user.role, 'Only school staff can see the staff register.');
    const onDate = optionalDate(request.query?.date, 'date') || new Date().toISOString().slice(0, 10);
    const staff = await db.query(
      'select id, user_id, name, employee_no from staff where school_id = $1 and status = $2 order by name',
      [request.user.schoolId, 'active']
    );
    const ids = staff.rows.map((s) => s.user_id).filter(Boolean);
    const records = ids.length
      ? await db.query(
          `select user_id, check_in, check_out, status, note from staff_attendance
            where school_id = $1 and on_date = $2 and user_id = any($3::uuid[])`,
          [request.user.schoolId, onDate, ids]
        )
      : { rows: [] };
    const byUser = new Map(records.rows.map((r) => [r.user_id, r]));
    return {
      date: onDate,
      register: staff.rows.map((s) => {
        const r = s.user_id ? byUser.get(s.user_id) : null;
        return { staffId: s.id, userId: s.user_id, name: s.name, employeeNo: s.employee_no, checkIn: r?.check_in || null, checkOut: r?.check_out || null, status: r?.status || null, note: r?.note || '' };
      }),
    };
  });

  // Upsert staff attendance (admin/support).
  app.post('/api/attendance/staff', async (request) => {
    if (!canManage(request.user.role) && request.user.role !== 'support_staff') {
      throw new AppError(403, 'area_denied', 'Only an admin or support staff can record staff attendance.');
    }
    assertArea(request.user, 'attendance');
    const body = request.body || {};
    if (!isUuid(body.userId)) bad('Choose a staff member.');
    const onDate = optionalDate(body.date, 'date') || new Date().toISOString().slice(0, 10);
    const status = ['present', 'absent', 'late', 'leave'].includes(body.status) ? body.status : 'present';
    const user = await db.query('select id from users where id = $1 and school_id = $2', [body.userId, request.user.schoolId]);
    if (!user.rowCount) notFound();

    await db.query(
      `insert into staff_attendance (school_id, user_id, on_date, check_in, check_out, status, note)
       values ($1, $2, $3, $4::time, $5::time, $6, $7)
       on conflict (user_id, on_date)
       do update set check_in = excluded.check_in, check_out = excluded.check_out, status = excluded.status, note = excluded.note`,
      [request.user.schoolId, body.userId, onDate, body.checkIn || null, body.checkOut || null, status, text(body.note, 200)]
    );

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'attendance.staff',
      table: 'staff_attendance',
      rowId: `${body.userId}:${onDate}`,
      after: { userId: body.userId, date: onDate, status },
      ip: request.ip,
    });

    return { ok: true };
  });

  // Send an email to parents of learners marked absent on a date.
  app.post('/api/attendance/alerts', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request) => {
    assertArea(request.user, 'attendance');
    assertStaffRole(request.user.role, 'Only school staff can send absence alerts.');
    const body = request.body || {};
    const onDate = optionalDate(body.date, 'date') || new Date().toISOString().slice(0, 10);
    const classId = body.classId;
    // A teacher may alert the parents of their own classes only.
    if (request.user.role === 'teacher' && !(isUuid(classId) && mayUseClass(request, classId))) notFound();

    const where = ['sa.school_id = $1', 'sa.on_date = $2', "sa.status = 'absent'"];
    const params = [request.user.schoolId, onDate];
    if (classId && isUuid(classId)) {
      params.push(classId);
      where.push('l.class_id = $' + params.length);
    }
    const rows = await db.query(
      `select distinct u.email, g.phone, l.name as learner_name
         from student_attendance sa
         join learners l on l.id = sa.learner_id
         left join guardian_learners gl on gl.learner_id = l.id
         left join guardians g on g.id = gl.guardian_id
         left join users u on u.id = g.user_id
        where ${where.join(' and ')}`,
      params
    );

    let sent = 0;
    let smsSent = 0;
    if (isEmailConfigured()) {
      for (const r of rows.rows) {
        if (!r.email) continue;
        const res = await sendEmail({
          to: r.email,
          subject: `Absence notice: ${r.learner_name}`,
          html: `<p>${escapeHtml(r.learner_name)} was marked absent on ${onDate}.</p><p>If this is a mistake, contact the school office.</p>`,
          text: `${r.learner_name} was marked absent on ${onDate}.`,
        });
        if (!res.error) sent += 1;
      }
    }
    if (isSmsConfigured()) {
      for (const r of rows.rows) {
        if (!r.phone) continue;
        try {
          await sendSms({ to: r.phone, message: `${r.learner_name} was marked absent on ${onDate}. Contact the school if this is a mistake.` });
          smsSent += 1;
        } catch (e) { /* skip */ }
      }
    }
    return { ok: true, absent: rows.rows.length, sent, emailConfigured: isEmailConfigured(), smsSent, smsConfigured: isSmsConfigured() };
  });
}