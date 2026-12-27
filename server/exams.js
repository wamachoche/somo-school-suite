// Exam helpers: checking input and rebuilding the term mark.
import { bad } from './errors.js';
import { text } from './util.js';

export const MAX_EXAMS_PER_TERM = 8;

// A name of 1 to 40 characters and a whole weight from 1 to 100.
export function cleanExamInput(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body?.name !== undefined) {
    const name = text(body?.name, 40);
    if (!name) bad('Give the exam a name, for example Mid-term.');
    out.name = name;
  }
  if (!partial || body?.weight !== undefined) {
    const weight = Number(body?.weight);
    if (!Number.isInteger(weight) || weight < 1 || weight > 100) bad('The weight must be a whole number from 1 to 100.');
    out.weight = weight;
  }
  return out;
}

// The term mark is the weighted average of the exams that have a mark, rounded
// to a whole number. An exam with no mark yet is left out, not counted as zero.
// The database does the same sum in rebuildTermMarks below; this copy is for tests.
export function weightedTermMark(parts) {
  const used = parts.filter((p) => p.pct !== null && p.pct !== undefined);
  if (!used.length) return null;
  const weight = used.reduce((n, p) => n + p.weight, 0);
  const total = used.reduce((n, p) => n + p.pct * p.weight, 0);
  return Math.round(total / weight);
}

// Write the term mark into assessments for every learner and learning area that
// has exam marks. Pass subjectId and learnerIds to rebuild only some of them.
export async function rebuildTermMarks(client, { schoolId, termId, subjectId = null, learnerIds = null }) {
  const params = [termId, schoolId];
  let extra = '';
  if (subjectId) {
    params.push(subjectId);
    extra += ` and em.subject_id = $${params.length}`;
  }
  if (learnerIds) {
    params.push(learnerIds);
    extra += ` and em.learner_id = any($${params.length}::uuid[])`;
  }
  const res = await client.query(
    `insert into assessments (school_id, learner_id, subject_id, term_id, pct, status)
     select $2::uuid, em.learner_id, em.subject_id, $1::uuid,
            round(sum(em.pct * e.weight)::numeric / sum(e.weight))::int, 'submitted'
       from exam_marks em
       join exams e on e.id = em.exam_id
      where e.term_id = $1 and e.school_id = $2 ${extra}
      group by em.learner_id, em.subject_id
     on conflict (learner_id, subject_id, term_id)
     do update set pct = excluded.pct, status = 'submitted', updated_at = now()`,
    params
  );
  return res.rowCount;
}
