// Named exams in a term, with weights, and the marks for each exam.
import { assertArea } from '../access.js';
import { validateMark } from '../../src/lib/rules.js';
import { AppError, bad, conflict, notFound } from '../errors.js';
import { tx } from '../db.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { MAX_EXAMS_PER_TERM, cleanExamInput, rebuildTermMarks } from '../exams.js';

const WRITERS = ['super_admin', 'school_admin', 'admin', 'head_teacher', 'deputy_principal'];

function needWriter(user) {
  assertArea(user, 'academics');
  if (!WRITERS.includes(user.role)) {
    throw new AppError(403, 'area_denied', 'Only a school admin or head teacher can set up exams.');
  }
}

const examDto = (r) => ({ id: r.id, termId: r.term_id, name: r.name, weight: r.weight, position: r.position });

export default async function examRoutes(app) {
  const db = app.db;

  async function loadExam(id, schoolId) {
    if (!isUuid(id)) notFound();
    const { rows } = await db.query('select * from exams where id = $1 and school_id = $2', [id, schoolId]);
    if (!rows.length) notFound();
    return rows[0];
  }

  // The exams of one term. Without a term, the current one.
  app.get('/api/exams', async (request) => {
    assertArea(request.user, 'academics');
    const schoolId = request.user.schoolId;
    let termId = request.query?.termId;
    if (termId && !isUuid(termId)) bad('Choose a term.');
    if (!termId) {
      const cur = await db.query(
        'select id from terms where school_id = $1 order by is_current desc, year desc, label desc limit 1',
        [schoolId]
      );
      termId = cur.rows[0]?.id;
    }
    if (!termId) return { termId: null, exams: [] };
    const term = await db.query('select id from terms where id = $1 and school_id = $2', [termId, schoolId]);
    if (!term.rowCount) notFound('That term is not in your school.');
    const rows = await db.query('select * from exams where term_id = $1 and school_id = $2 order by position, created_at', [
      termId,
      schoolId,
    ]);
    return { termId, exams: rows.rows.map(examDto) };
  });

  app.post('/api/exams', async (request) => {
    needWriter(request.user);
    const schoolId = request.user.schoolId;
    const body = request.body || {};
    if (!isUuid(body.termId)) bad('Choose a term.');
    const term = await db.query('select id from terms where id = $1 and school_id = $2', [body.termId, schoolId]);
    if (!term.rowCount) notFound('That term is not in your school.');
    const clean = cleanExamInput(body);

    return tx(db, async (client) => {
      await client.query('select id from terms where id = $1 for update', [body.termId]);
      const existing = await client.query('select name from exams where term_id = $1', [body.termId]);
      if (existing.rowCount >= MAX_EXAMS_PER_TERM) bad(`A term can have at most ${MAX_EXAMS_PER_TERM} exams.`);
      if (existing.rows.some((r) => r.name.toLowerCase() === clean.name.toLowerCase())) {
        conflict('This term already has an exam with that name.');
      }
      const made = await client.query(
        `insert into exams (school_id, term_id, name, weight, position)
         values ($1, $2, $3, $4, $5) returning *`,
        [schoolId, body.termId, clean.name, clean.weight, existing.rowCount]
      );
      await audit(client, {
        schoolId,
        actorId: request.user.id,
        action: 'exam.create',
        table: 'exams',
        rowId: made.rows[0].id,
        after: { termId: body.termId, ...clean },
        ip: request.ip,
      });
      return { exam: examDto(made.rows[0]) };
    });
  });

  app.patch('/api/exams/:id', async (request) => {
    needWriter(request.user);
    const schoolId = request.user.schoolId;
    const before = await loadExam(request.params.id, schoolId);
    const clean = cleanExamInput(request.body || {}, { partial: true });
    if (!Object.keys(clean).length) bad('There is nothing to change.');

    return tx(db, async (client) => {
      if (clean.name) {
        const dup = await client.query(
          'select 1 from exams where term_id = $1 and lower(name) = lower($2) and id <> $3',
          [before.term_id, clean.name, before.id]
        );
        if (dup.rowCount) conflict('This term already has an exam with that name.');
      }
      const updated = await client.query(
        'update exams set name = $1, weight = $2 where id = $3 and school_id = $4 returning *',
        [clean.name ?? before.name, clean.weight ?? before.weight, before.id, schoolId]
      );
      // A new weight changes the term marks that were built from this exam.
      const rebuilt = await rebuildTermMarks(client, { schoolId, termId: before.term_id });
      await audit(client, {
        schoolId,
        actorId: request.user.id,
        action: 'exam.update',
        table: 'exams',
        rowId: before.id,
        before: { name: before.name, weight: before.weight },
        after: clean,
        ip: request.ip,
      });
      return { exam: examDto(updated.rows[0]), termMarksRebuilt: rebuilt };
    });
  });

  app.delete('/api/exams/:id', async (request) => {
    needWriter(request.user);
    const schoolId = request.user.schoolId;
    const before = await loadExam(request.params.id, schoolId);
    return tx(db, async (client) => {
      await client.query('delete from exams where id = $1 and school_id = $2', [before.id, schoolId]);
      // Learners with other exam marks get a term mark without this exam. A learner
      // whose only marks were in this exam keeps the term mark already saved.
      const rebuilt = await rebuildTermMarks(client, { schoolId, termId: before.term_id });
      await audit(client, {
        schoolId,
        actorId: request.user.id,
        action: 'exam.delete',
        table: 'exams',
        rowId: before.id,
        before: { name: before.name, weight: before.weight, termId: before.term_id },
        ip: request.ip,
      });
      return { ok: true, termMarksRebuilt: rebuilt };
    });
  });

  // Marks of one exam for one learning area.
  app.get('/api/exams/:id/marks', async (request) => {
    assertArea(request.user, 'academics');
    const exam = await loadExam(request.params.id, request.user.schoolId);
    const subjectId = request.query?.subjectId;
    if (!isUuid(subjectId)) bad('Choose a learning area.');
    const rows = await db.query(
      'select learner_id, pct from exam_marks where exam_id = $1 and subject_id = $2',
      [exam.id, subjectId]
    );
    return { marks: rows.rows.map((r) => ({ learnerId: r.learner_id, pct: r.pct })) };
  });

  // Save marks of one exam for one learning area: { subjectId, marks: [{ learnerId, pct }] }.
  // An empty pct removes that mark. The term mark is rebuilt for these learners.
  app.put('/api/exams/:id/marks', async (request) => {
    assertArea(request.user, 'academics');
    const schoolId = request.user.schoolId;
    const exam = await loadExam(request.params.id, schoolId);
    const body = request.body || {};
    if (!isUuid(body.subjectId)) bad('Choose a learning area.');
    const subject = await db.query('select id, name, class_id from subjects where id = $1 and school_id = $2', [
      body.subjectId,
      schoolId,
    ]);
    if (!subject.rowCount) notFound('That learning area is not in your school.');
    const marks = Array.isArray(body.marks) ? body.marks : [];
    if (!marks.length) bad('Add at least one mark.');
    if (marks.length > 500) bad('Too many marks at once.');

    const learnerIds = [...new Set(marks.map((m) => m?.learnerId).filter(isUuid))];
    const found = await db.query(
      'select id, class_id from learners where school_id = $1 and id = any($2::uuid[]) and deleted_at is null',
      [schoolId, learnerIds]
    );
    const byId = new Map(found.rows.map((r) => [r.id, r]));

    return tx(db, async (client) => {
      let saved = 0;
      let skipped = 0;
      const touched = [];
      for (const m of marks) {
        const learner = byId.get(m?.learnerId);
        const checked = validateMark(m?.pct);
        if (!learner || !checked.ok || learner.class_id !== subject.rows[0].class_id) {
          skipped += 1;
          continue;
        }
        if (request.user.role === 'teacher') {
          const allowed = (request.links.marks || []).some(
            (x) => x.classId === learner.class_id && (x.subject === '*' || x.subject === subject.rows[0].name)
          );
          if (!allowed) {
            skipped += 1;
            continue;
          }
        }
        if (checked.value === null) {
          await client.query('delete from exam_marks where exam_id = $1 and learner_id = $2 and subject_id = $3', [
            exam.id,
            learner.id,
            subject.rows[0].id,
          ]);
        } else {
          await client.query(
            `insert into exam_marks (exam_id, learner_id, subject_id, pct)
             values ($1, $2, $3, $4)
             on conflict (exam_id, learner_id, subject_id)
             do update set pct = excluded.pct, updated_at = now()`,
            [exam.id, learner.id, subject.rows[0].id, checked.value]
          );
        }
        touched.push(learner.id);
        saved += 1;
      }
      if (touched.length) {
        await rebuildTermMarks(client, {
          schoolId,
          termId: exam.term_id,
          subjectId: subject.rows[0].id,
          learnerIds: touched,
        });
      }
      await audit(client, {
        schoolId,
        actorId: request.user.id,
        action: 'exam.marks',
        table: 'exam_marks',
        rowId: exam.id,
        after: { subjectId: subject.rows[0].id, saved, skipped },
        ip: request.ip,
      });
      return { ok: true, saved, skipped };
    });
  });
}
