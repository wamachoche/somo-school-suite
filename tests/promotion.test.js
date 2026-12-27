import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';
import { cleanMoves, suggestTarget } from '../server/promotion.js';

process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_MAX = '500';

let app;
let handle;
const newClient = makeClientFactory(() => app);

before(async () => {
  handle = await startTestDatabase();
  app = await buildApp({ db: handle.pool });
});
after(async () => {
  await app?.close();
  await handle?.stop();
});

async function school(name, email) {
  const client = newClient();
  const res = await client.post('/api/auth/register', { schoolName: name, county: 'Nairobi', email, password: 'demo12345' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const boot = await client.get('/api/bootstrap');
  client.cls = (n) => boot.body.classes.find((c) => c.name === n).id;
  return client;
}

test('the next class is suggested from the name', () => {
  const classes = [
    { id: 'a', name: 'Grade 7' },
    { id: 'b', name: 'Grade 8' },
    { id: 'c', name: 'Form 1' },
  ];
  assert.equal(suggestTarget('Grade 7', classes), 'b');
  assert.equal(suggestTarget('Grade 8', classes), null);
  assert.equal(suggestTarget('Form 1', classes), null);
  assert.equal(suggestTarget('Playgroup', classes), null);
});

test('moves are checked', () => {
  const a = '11111111-1111-4111-8111-111111111111';
  const b = '22222222-2222-4222-8222-222222222222';
  const ids = new Set([a, b]);
  assert.deepEqual(cleanMoves([{ fromClassId: a, toClassId: b }, { fromClassId: b, toClassId: null }], ids), [
    { fromClassId: a, toClassId: b },
    { fromClassId: b, toClassId: null },
  ]);
  assert.throws(() => cleanMoves([], ids));
  assert.throws(() => cleanMoves('x', ids));
  assert.throws(() => cleanMoves([{ fromClassId: a, toClassId: a }], ids));
  assert.throws(() => cleanMoves([{ fromClassId: a, toClassId: b }, { fromClassId: a, toClassId: null }], ids));
  assert.throws(() => cleanMoves([{ fromClassId: 'nope', toClassId: b }], ids));
  assert.throws(() => cleanMoves([{ fromClassId: a, toClassId: '33333333-3333-4333-8333-333333333333' }], ids));
});

test('promote a chain of classes, then undo', async () => {
  const admin = await school('Promote One School', 'admin@promoteone.ac.ke');
  const g7 = admin.cls('Grade 7');
  const g8 = admin.cls('Grade 8');
  const g9 = admin.cls('Grade 9');
  await admin.post('/api/learners', { name: 'Amina Achieng', classId: g7 });
  await admin.post('/api/learners', { name: 'Brian Otieno', classId: g8 });
  await admin.post('/api/learners', { name: 'Cynthia Wanjiru', classId: g9 });

  const plan = await admin.get('/api/promotions/plan');
  assert.equal(plan.status, 200);
  assert.equal(plan.body.classes.find((c) => c.id === g7).learners, 1);
  assert.equal(plan.body.classes.find((c) => c.id === g7).suggestedTo, g8);

  const run = await admin.post('/api/promotions', {
    label: 'End of year',
    moves: [
      { fromClassId: g7, toClassId: g8 },
      { fromClassId: g8, toClassId: g9 },
      { fromClassId: g9, toClassId: null },
    ],
  });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.equal(run.body.moved, 3);

  // Nobody moved twice: Amina is in 8, Brian in 9, Cynthia has left.
  const all = (await admin.get('/api/learners')).body.learners;
  const by = (name) => all.find((l) => l.name === name);
  assert.equal(by('Amina Achieng').classId, g8);
  assert.equal(by('Brian Otieno').classId, g9);
  assert.equal(by('Cynthia Wanjiru').active, false);

  const history = await admin.get('/api/promotions');
  assert.equal(history.body.promotions.length, 1);
  assert.equal(history.body.promotions[0].moved, 3);

  const undo = await admin.post(`/api/promotions/${run.body.id}/undo`, {});
  assert.equal(undo.status, 200, JSON.stringify(undo.body));
  assert.deepEqual(undo.body, { restored: 3, skipped: 0 });
  const back = (await admin.get('/api/learners')).body.learners;
  const b = (name) => back.find((l) => l.name === name);
  assert.equal(b('Amina Achieng').classId, g7);
  assert.equal(b('Brian Otieno').classId, g8);
  assert.equal(b('Cynthia Wanjiru').active, true);

  const again = await admin.post(`/api/promotions/${run.body.id}/undo`, {});
  assert.equal(again.status, 409);
});

test('undo leaves alone a learner who was changed after the promotion', async () => {
  const admin = await school('Promote Two School', 'admin@promotetwo.ac.ke');
  const g7 = admin.cls('Grade 7');
  const g8 = admin.cls('Grade 8');
  const g9 = admin.cls('Grade 9');
  const a = await admin.post('/api/learners', { name: 'Amina Achieng', classId: g7 });
  await admin.post('/api/learners', { name: 'Brian Otieno', classId: g7 });
  const run = await admin.post('/api/promotions', { moves: [{ fromClassId: g7, toClassId: g8 }] });
  assert.equal(run.body.moved, 2);
  // Amina is moved again by hand.
  await admin.patch(`/api/learners/${a.body.learner.id}`, { classId: g9 });
  const undo = await admin.post(`/api/promotions/${run.body.id}/undo`, {});
  assert.deepEqual(undo.body, { restored: 1, skipped: 1 });
  const all = (await admin.get('/api/learners')).body.learners;
  assert.equal(all.find((l) => l.name === 'Amina Achieng').classId, g9);
  assert.equal(all.find((l) => l.name === 'Brian Otieno').classId, g7);
});

test('promotion needs real classes and learners, and stays inside the school', async () => {
  const admin = await school('Promote Three School', 'admin@promotethree.ac.ke');
  const other = await school('Promote Other School', 'admin@promoteother.ac.ke');
  const g7 = admin.cls('Grade 7');
  const g8 = admin.cls('Grade 8');

  const empty = await admin.post('/api/promotions', { moves: [{ fromClassId: g7, toClassId: g8 }] });
  assert.equal(empty.status, 400);

  await admin.post('/api/learners', { name: 'Amina Achieng', classId: g7 });
  const foreign = await admin.post('/api/promotions', { moves: [{ fromClassId: g7, toClassId: other.cls('Grade 8') }] });
  assert.equal(foreign.status, 400);

  const run = await admin.post('/api/promotions', { moves: [{ fromClassId: g7, toClassId: g8 }] });
  assert.equal(run.status, 200);
  // Another school cannot see or undo it.
  assert.equal((await other.get('/api/promotions')).body.promotions.length, 0);
  assert.equal((await other.post(`/api/promotions/${run.body.id}/undo`, {})).status, 404);

  const stranger = newClient();
  assert.ok([401, 403].includes((await stranger.get('/api/promotions/plan')).status));
});
