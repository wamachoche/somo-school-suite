import test from 'node:test';
import assert from 'node:assert/strict';
import {
  can,
  canManage,
  nextAdmissionNumber,
  cleanAdmPrefix,
  validateMark,
  validatePayment,
  activeTerm,
  greeting,
  paginate,
} from '../src/lib/rules.js';

test('role permissions match the sidebar', () => {
  assert.equal(can('admin', 'analytics'), true);
  assert.equal(can('teacher', 'analytics'), false);
  assert.equal(can('teacher', 'academics'), true);
  assert.equal(can('parent', 'fees'), true);
  assert.equal(can('student', 'fees'), false);
  assert.equal(can('parent', 'learners'), false);
  assert.equal(can('teacher', 'learners'), true);
  assert.equal(can('nobody', 'overview'), false);
  assert.equal(can('admin', 'made-up-area'), false);
});

test('only an admin can manage records', () => {
  assert.equal(canManage('admin'), true);
  assert.equal(canManage('teacher'), false);
  assert.equal(canManage('parent'), false);
});

test('admission numbers stay unique after a deletion', () => {
  const learners = [
    { adm: 'SOM/26/001' },
    { adm: 'SOM/26/007' },
    { adm: 'SOM/25/099' },
    { adm: 'bad value' },
  ];
  assert.equal(nextAdmissionNumber(learners, 26), 'SOM/26/008');
  assert.equal(nextAdmissionNumber([], 26), 'SOM/26/001');
});

test('marks accept 0 to 100 and reject anything else', () => {
  assert.deepEqual(validateMark(''), { ok: true, value: null });
  assert.deepEqual(validateMark('72'), { ok: true, value: 72 });
  assert.deepEqual(validateMark(0), { ok: true, value: 0 });
  assert.deepEqual(validateMark(100), { ok: true, value: 100 });

  for (const bad of ['-3', '101', 'abc', 'NaN', Infinity]) {
    const result = validateMark(bad);
    assert.equal(result.ok, false, `expected ${String(bad)} to fail`);
    assert.equal(typeof result.error, 'string');
  }
});

test('payments cannot be empty, negative or over the balance', () => {
  const base = { balance: 5000, ref: 'QK1', existingRefs: ['QK9'] };
  assert.equal(validatePayment({ ...base, amount: '500' }), null);
  assert.equal(validatePayment({ ...base, amount: '5000' }), null);
  assert.match(validatePayment({ ...base, amount: '' }), /Enter the amount/);
  assert.match(validatePayment({ ...base, amount: '0' }), /more than zero/);
  assert.match(validatePayment({ ...base, amount: '-40' }), /more than zero/);
  assert.match(validatePayment({ ...base, amount: 'abc' }), /Enter the amount/);
  assert.match(validatePayment({ ...base, amount: '6000' }), /more than the balance/);
  assert.match(validatePayment({ ...base, amount: '100', ref: '  qk9 ' }), /already recorded/);
});

test('payment of zero balance is refused', () => {
  assert.match(validatePayment({ amount: '10', balance: 0, ref: '' }), /more than the balance/);
});

test('term and greeting come from real values', () => {
  assert.equal(activeTerm('Term 3 · 2026'), 'Term 3');
  assert.equal(activeTerm('Term 1'), 'Term 1');
  assert.equal(activeTerm(''), 'Term 2');
  assert.equal(greeting(new Date('2026-01-01T07:00:00')), 'Good morning');
  assert.equal(greeting(new Date('2026-01-01T13:00:00')), 'Good afternoon');
  assert.equal(greeting(new Date('2026-01-01T20:00:00')), 'Good evening');
});

test('pagination keeps the page inside the real range', () => {
  const rows = Array.from({ length: 23 }, (_, i) => i);
  assert.equal(paginate(rows, 1, 10).rows.length, 10);
  assert.equal(paginate(rows, 3, 10).rows.length, 3);
  assert.equal(paginate(rows, 99, 10).page, 3);
  assert.equal(paginate(rows, -4, 10).page, 1);
  assert.equal(paginate([], 1, 10).pages, 1);
});

test('a school prefix is used and counted on its own', () => {
  const learners = [{ adm: 'SOM/26/009' }, { adm: 'NGO/26/002' }, { adm: 'NGO/25/050' }];
  assert.equal(nextAdmissionNumber(learners, 26, 'NGO'), 'NGO/26/003');
  assert.equal(nextAdmissionNumber(learners, 26, 'ABC'), 'ABC/26/001');
  assert.equal(nextAdmissionNumber(learners, 26), 'SOM/26/010');
  // A bad prefix falls back to SOM and cannot inject a pattern.
  assert.equal(nextAdmissionNumber(learners, 26, '.*'), 'SOM/26/010');
});

test('a prefix is 2 to 6 capitals or digits starting with a letter', () => {
  assert.equal(cleanAdmPrefix(' ngo '), 'NGO');
  assert.equal(cleanAdmPrefix('K2'), 'K2');
  for (const bad of ['', 'A', 'TOOLONG7', '1AB', 'AB/', 'A B', null, undefined]) {
    assert.equal(cleanAdmPrefix(bad), null, String(bad));
  }
});
