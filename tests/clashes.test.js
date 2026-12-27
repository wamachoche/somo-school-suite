import test from 'node:test';
import assert from 'node:assert/strict';
import { findClashes } from '../server/clashes.js';

const row = (subject) => Array.from({ length: 9 }, () => ({ subject }));
const grid = (monday) => ({ Monday: monday, Tuesday: Array.from({ length: 9 }, () => ({})), Wednesday: Array.from({ length: 9 }, () => ({})), Thursday: Array.from({ length: 9 }, () => ({})), Friday: Array.from({ length: 9 }, () => ({})) });

test('flags a teacher in two classes in the same period', () => {
  const a = row('Maths'); const b = row('English'); a[0] = { subject: 'Maths' }; b[0] = { subject: 'Maths' };
  const out = findClashes({ g7: grid(a), g8: grid(b) }, [
    { userId: 'u1', name: 'Tom', classKey: 'g7', subject: 'Maths' },
    { userId: 'u1', name: 'Tom', classKey: 'g8', subject: 'Maths' },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].period, 0);
  assert.deepEqual(out[0].classes, ['g7', 'g8']);
});

test('no clash when the lessons differ or different teachers', () => {
  const a = row('Maths'); const b = row('English');
  assert.equal(findClashes({ g7: grid(a), g8: grid(b) }, [
    { userId: 'u1', name: 'Tom', classKey: 'g7', subject: 'Maths' },
    { userId: 'u1', name: 'Tom', classKey: 'g8', subject: 'Maths' },
  ]).length, 0);
});

test('a whole-class teacher does not clash on subjects someone else teaches', () => {
  const a = row('Maths'); const b = row('Maths');
  const out = findClashes({ g7: grid(a), g8: grid(b) }, [
    { userId: 'u1', name: 'Tom', classKey: 'g7', subject: '*' },
    { userId: 'u1', name: 'Tom', classKey: 'g8', subject: '*' },
    { userId: 'u2', name: 'Ann', classKey: 'g8', subject: 'Maths' },
    { userId: 'u3', name: 'Joe', classKey: 'g7', subject: 'Maths' },
    { userId: 'u2', name: 'Ann', classKey: 'g7', subject: 'Other' },
    { userId: 'u2', name: 'Ann', classKey: 'g8', subject: 'Other' },
  ].filter((a) => a.name !== 'Ann' || a.subject !== 'Other'));
  assert.equal(out.length, 0);
});

test('breaks are ignored', () => {
  const a = row('Maths'); a[3] = { break: true };
  assert.equal(findClashes({ g7: grid(a), g8: grid(a) }, [
    { userId: 'u1', name: 'T', classKey: 'g7', subject: '*' }, { userId: 'u1', name: 'T', classKey: 'g8', subject: '*' },
  ]).filter((c) => c.period === 3).length, 0);
});
