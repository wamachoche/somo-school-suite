// School structure: classes, subjects and the three terms.
import { CLASSES, SUBJECTS } from '../src/lib/seed.js';
import { currentTermIndex } from './util.js';

const TERM_LABELS = ['Term 1', 'Term 2', 'Term 3'];

export async function seedSchool(client, { name, county, code, year = new Date().getFullYear(), now = new Date() }) {
  const { rows } = await client.query(
    'insert into schools (name, code, county) values ($1, $2, $3) returning *',
    [name, code, county]
  );
  const school = rows[0];
  const current = currentTermIndex(now);

  for (const cls of CLASSES) {
    const created = await client.query(
      'insert into classes (school_id, name, level, curriculum) values ($1, $2, $3, $4) returning id',
      [school.id, cls.name, cls.level, cls.curriculum]
    );
    for (const subject of SUBJECTS[cls.curriculum]) {
      await client.query(
        'insert into subjects (school_id, class_id, name) values ($1, $2, $3)',
        [school.id, created.rows[0].id, subject]
      );
    }
  }

  for (let i = 0; i < TERM_LABELS.length; i += 1) {
    await client.query(
      'insert into terms (school_id, label, year, is_current) values ($1, $2, $3, $4)',
      [school.id, TERM_LABELS[i], year, i === current]
    );
  }

  return school;
}
