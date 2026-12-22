// Marks. A teacher may write only a class and subject pair in their own scope.
import { assertArea, assertLearnerRead, assertMarkWrite } from '../access.js';
import { validateMark } from '../../src/lib/rules.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid, loadLearner } from '../rows.js';
import { text } from '../util.js';

export default async function markRoutes(app) {
  const db = app.db;

  // The subjects of a class, with the saved mark for one term.
  app.get('/api/marks', async (request) => {
    assertArea(request.user, 'reports');
    const learnerId = request.query?.learnerId;
    const termId = request.query?.termId;
    if (!isUuid(learnerId) || !isUuid(termId)) bad('Choose a learner and a term.');

    const learner = await loadLearner(db, request.user.schoolId, learnerId);
    assertLearnerRead(request.user, learner, request.links);

    const term = await db.query('select id, label, year from terms where id = $1 and school_id = $2', [
      termId,
      request.user.schoolId,
    ]);
    if (!term.rowCount) notFound('That term is not in your school.');

    const subjects = await db.query(
      'select id, name from subjects where class_id = $1 and school_id = $2 order by name',
      [learner.classId, request.user.schoolId]
    );
    const marks = await db.query(
      'select subject_id, pct from assessments where learner_id = $1 and term_id = $2 and school_id = $3',
      [learner.id, termId, request.user.schoolId]
    );
    const bySubject = new Map(marks.rows.map((r) => [r.subject_id, r.pct]));

    return {
      learner,
      term: term.rows[0],
      subjects: subjects.rows.map((s) => ({ id: s.id, name: s.name, pct: bySubject.get(s.id) ?? null })),
    };
  });

  app.put('/api/marks', async (request) => {
    assertArea(request.user, 'academics');
    const body = request.body || {};
    if (!isUuid(body.learnerId) || !isUuid(body.subjectId) || !isUuid(body.termId)) {
      bad('Choose a learner, a learning area and a term.');
    }

    const checked = validateMark(body.pct);
    if (!checked.ok) bad(checked.error, 'bad_mark');

    const learner = await loadLearner(db, request.user.schoolId, body.learnerId);
    const subject = await db.query(
      'select id, name, class_id from subjects where id = $1 and school_id = $2',
      [body.subjectId, request.user.schoolId]
    );
    if (!subject.rowCount) notFound('That learning area is not in your school.');
    const term = await db.query('select id from terms where id = $1 and school_id = $2', [
      body.termId,
      request.user.schoolId,
    ]);
    if (!term.rowCount) notFound('That term is not in your school.');

    // The row check uses the class from the database, not from the request.
    assertMarkWrite(
      request.user,
      {
        learnerId: learner.id,
        classId: learner.classId,
        subject: subject.rows[0].name,
        schoolId: request.user.schoolId,
      },
      request.links
    );

    // The class check runs after the row check, so a hidden learner gives 404.
    if (subject.rows[0].class_id !== learner.classId) {
      bad('That learning area is not in the learner class.', 'bad_subject');
    }

    const saved = await db.query(
      `insert into assessments (school_id, learner_id, subject_id, term_id, pct, status)
       values ($1, $2, $3, $4, $5, 'submitted')
       on conflict (learner_id, subject_id, term_id)
       do update set pct = excluded.pct, status = 'submitted', updated_at = now()
       returning id, pct`,
      [request.user.schoolId, learner.id, body.subjectId, body.termId, checked.value]
    );

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'mark.save',
      table: 'assessments',
      rowId: saved.rows[0].id,
      after: {
        learnerId: learner.id,
        subjectId: body.subjectId,
        termId: body.termId,
        pct: saved.rows[0].pct,
      },
      ip: request.ip,
    });

    return {
      mark: {
        learnerId: learner.id,
        subjectId: body.subjectId,
        subject: text(subject.rows[0].name),
        termId: body.termId,
        pct: saved.rows[0].pct,
      },
    };
  });

  // All marks for the school, in one request, for the signed-in user's scope.
  app.get('/api/assessments', async (request) => {
    assertArea(request.user, 'overview');
    const params = [request.user.schoolId];
    let learnerFilter = '';
    if (request.user.role === 'teacher') {
      if (!request.links.classIds.length) return { assessments: [] };
      params.push(request.links.classIds);
      learnerFilter = ` and l.class_id = any($${params.length}::uuid[])`;
    } else if (request.user.role === 'student' || request.user.role === 'parent') {
      if (!request.links.learnerIds.length) return { assessments: [] };
      params.push(request.links.learnerIds);
      learnerFilter = ` and a.learner_id = any($${params.length}::uuid[])`;
    }
    const rows = await db.query(
      `select a.learner_id, a.pct, s.name as subject_name, t.label as term_label
         from assessments a
         join subjects s on s.id = a.subject_id
         join terms t on t.id = a.term_id
         join learners l on l.id = a.learner_id
        where a.school_id = $1 ${learnerFilter}`,
      params
    );
    return {
      assessments: rows.rows.map((r) => ({
        learnerId: r.learner_id,
        subject: r.subject_name,
        term: r.term_label,
        pct: r.pct,
      })),
    };
  });

  // Bulk marks upload: { termId, subjectId, classId, marks: [{learnerId, pct}] }.
  app.post('/api/marks/bulk', async (request) => {
    assertArea(request.user, 'academics');
    const body = request.body || {};
    if (!isUuid(body.termId) || !isUuid(body.subjectId)) bad('Choose a term and a learning area.');
    const term = await db.query('select id from terms where id = $1 and school_id = $2', [body.termId, request.user.schoolId]);
    if (!term.rowCount) notFound('That term is not in your school.');
    const subject = await db.query('select id, name, class_id from subjects where id = $1 and school_id = $2', [body.subjectId, request.user.schoolId]);
    if (!subject.rowCount) notFound('That learning area is not in your school.');
    const marks = Array.isArray(body.marks) ? body.marks : [];
    if (!marks.length) bad('Add at least one mark.');
    if (marks.length > 500) bad('Too many marks at once.');

    // Fetch all referenced learners in one query (avoids an N+1).
    const learnerIds = [...new Set(marks.map((m) => m?.learnerId).filter(isUuid))];
    const learnerMap = new Map();
    if (learnerIds.length) {
      const lrows = await db.query(
        'select id, class_id from learners where school_id = $1 and id = any($2::uuid[]) and deleted_at is null',
        [request.user.schoolId, learnerIds]
      );
      for (const r of lrows.rows) learnerMap.set(r.id, r);
    }

    let saved = 0;
    for (const m of marks) {
      if (!isUuid(m?.learnerId)) continue;
      const checked = validateMark(m.pct);
      if (!checked.ok) continue;
      const learner = learnerMap.get(m.learnerId);
      if (!learner) continue;
      if (learner.class_id !== subject.rows[0].class_id) continue;
      // scope check for teachers
      if (request.user.role === 'teacher') {
        const allowed = (request.links.marks || []).some((x) => x.classId === learner.class_id && (x.subject === '*' || x.subject === subject.rows[0].name));
        if (!allowed) continue;
      }
      await db.query(
        `insert into assessments (school_id, learner_id, subject_id, term_id, pct, status)
         values ($1, $2, $3, $4, $5, 'submitted')
         on conflict (learner_id, subject_id, term_id)
         do update set pct = excluded.pct, status = 'submitted', updated_at = now()`,
        [request.user.schoolId, m.learnerId, body.subjectId, body.termId, checked.value]
      );
      saved += 1;
    }
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'mark.bulk', table: 'assessments', rowId: body.subjectId,
      after: { termId: body.termId, subjectId: body.subjectId, count: saved }, ip: request.ip,
    });
    return { ok: true, saved };
  });

  // Approve all marks for a subject/class/term (admin only).
  app.post('/api/marks/approve', async (request) => {
    if (!['super_admin','school_admin','admin','head_teacher','deputy_principal'].includes(request.user.role)) {
      throw new AppError(403, 'area_denied', 'Only a school admin can approve marks.');
    }
    assertArea(request.user, 'academics');
    const body = request.body || {};
    if (!isUuid(body.termId) || !isUuid(body.subjectId)) bad('Choose a term and a learning area.');
    const updated = await db.query(
      `update assessments set status = 'approved', approved_by = $1, approved_at = now()
        where school_id = $2 and term_id = $3 and subject_id = $4 and status in ('draft','submitted')
        returning id`,
      [request.user.id, request.user.schoolId, body.termId, body.subjectId]
    );
    await audit(db, {
      schoolId: request.user.schoolId, actorId: request.user.id,
      action: 'mark.approve', table: 'assessments', rowId: body.subjectId,
      after: { termId: body.termId, subjectId: body.subjectId, count: updated.rowCount }, ip: request.ip,
    });
    return { ok: true, approved: updated.rowCount };
  });

}
