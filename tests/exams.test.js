import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';
import { cleanExamInput, weightedTermMark } from '../server/exams.js';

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
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const g8 = boot.body.classes.find((c) => c.name === 'Grade 8');
  client.termId = boot.body.currentTerm.id;
  client.subject = g7.subjects[0].id;
  client.otherClassSubject = g8.subjects[0].id;
  const learner = await client.post('/api/learners', { name: 'Amina Achieng', classId: g7.id });
  client.learnerId = learner.body.learner.id;
  return client;
}

const termMark = async (client) => {
  const res = await client.get(`/api/marks?learnerId=${client.learnerId}&termId=${client.termId}`);
  return res.body.subjects.find((s) => s.id === client.subject).pct;
};

test('the weighted term mark leaves out exams with no mark', () => {
  assert.equal(weightedTermMark([]), null);
  assert.equal(weightedTermMark([{ weight: 30, pct: 80 }, { weight: 70, pct: null }]), 80);
  assert.equal(weightedTermMark([{ weight: 30, pct: 80 }, { weight: 70, pct: 60 }]), 66);
  assert.equal(weightedTermMark([{ weight: 1, pct: 1 }, { weight: 1, pct: 2 }]), 2);
});

test('exam input is checked', () => {
  assert.deepEqual(cleanExamInput({ name: ' Mid-term ', weight: 30 }), { name: 'Mid-term', weight: 30 });
  for (const weight of [0, 101, 2.5, 'x', undefined]) assert.throws(() => cleanExamInput({ name: 'A', weight }), String(weight));
  assert.throws(() => cleanExamInput({ name: '  ', weight: 10 }));
  assert.deepEqual(cleanExamInput({ weight: 40 }, { partial: true }), { weight: 40 });
});

test('exam marks build the term mark, and a change of weight rebuilds it', async () => {
  const admin = await school('Exam One School', 'admin@examone.ac.ke');
  const cat = await admin.post('/api/exams', { termId: admin.termId, name: 'CAT 1', weight: 30 });
  assert.equal(cat.status, 200, JSON.stringify(cat.body));
  const end = await admin.post('/api/exams', { termId: admin.termId, name: 'End term', weight: 70 });
  assert.equal(end.status, 200);

  const list = await admin.get(`/api/exams?termId=${admin.termId}`);
  assert.deepEqual(list.body.exams.map((e) => e.name), ['CAT 1', 'End term']);

  const m1 = await admin.put(`/api/exams/${cat.body.exam.id}/marks`, {
    subjectId: admin.subject,
    marks: [{ learnerId: admin.learnerId, pct: 80 }],
  });
  assert.equal(m1.status, 200, JSON.stringify(m1.body));
  assert.equal(m1.body.saved, 1);
  // Only CAT 1 is marked, so the term mark is the CAT 1 mark, not 24.
  assert.equal(await termMark(admin), 80);

  await admin.put(`/api/exams/${end.body.exam.id}/marks`, {
    subjectId: admin.subject,
    marks: [{ learnerId: admin.learnerId, pct: 60 }],
  });
  assert.equal(await termMark(admin), 66);

  const saved = await admin.get(`/api/exams/${end.body.exam.id}/marks?subjectId=${admin.subject}`);
  assert.deepEqual(saved.body.marks, [{ learnerId: admin.learnerId, pct: 60 }]);

  // Equal weights: (80 + 60) / 2.
  const patched = await admin.patch(`/api/exams/${end.body.exam.id}`, { weight: 30 });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(await termMark(admin), 70);

  // Remove the end term exam: the term mark is CAT 1 alone again.
  const gone = await admin.del(`/api/exams/${end.body.exam.id}`);
  assert.equal(gone.status, 200, JSON.stringify(gone.body));
  assert.equal(await termMark(admin), 80);

  // An empty mark removes that exam mark.
  const cleared = await admin.put(`/api/exams/${cat.body.exam.id}/marks`, {
    subjectId: admin.subject,
    marks: [{ learnerId: admin.learnerId, pct: '' }],
  });
  assert.equal(cleared.status, 200);
  const after = await admin.get(`/api/exams/${cat.body.exam.id}/marks?subjectId=${admin.subject}`);
  assert.deepEqual(after.body.marks, []);
});

test('a term mark typed by hand still works when there are no exam marks', async () => {
  const admin = await school('Exam Two School', 'admin@examtwo.ac.ke');
  const put = await admin.put('/api/marks', { learnerId: admin.learnerId, subjectId: admin.subject, termId: admin.termId, pct: 55 });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal(await termMark(admin), 55);
  const cat = await admin.post('/api/exams', { termId: admin.termId, name: 'CAT 1', weight: 100 });
  assert.equal(cat.status, 200);
  // Adding an exam alone does not touch the hand-typed mark.
  assert.equal(await termMark(admin), 55);
});

test('bad exams, duplicate names, other classes and other schools are refused', async () => {
  const admin = await school('Exam Three School', 'admin@examthree.ac.ke');
  const other = await school('Exam Other School', 'admin@examother.ac.ke');
  for (const weight of [0, 101, 2.5, 'x']) {
    assert.equal((await admin.post('/api/exams', { termId: admin.termId, name: 'A', weight })).status, 400, String(weight));
  }
  assert.equal((await admin.post('/api/exams', { termId: admin.termId, name: '', weight: 10 })).status, 400);
  const first = await admin.post('/api/exams', { termId: admin.termId, name: 'Mid-term', weight: 40 });
  assert.equal(first.status, 200);
  assert.equal((await admin.post('/api/exams', { termId: admin.termId, name: 'mid-term', weight: 10 })).status, 409);

  // A learning area of another class is skipped.
  const wrong = await admin.put(`/api/exams/${first.body.exam.id}/marks`, {
    subjectId: admin.otherClassSubject,
    marks: [{ learnerId: admin.learnerId, pct: 50 }],
  });
  assert.equal(wrong.status, 200);
  assert.equal(wrong.body.saved, 0);
  assert.equal(wrong.body.skipped, 1);
  // A mark out of range is skipped.
  const high = await admin.put(`/api/exams/${first.body.exam.id}/marks`, {
    subjectId: admin.subject,
    marks: [{ learnerId: admin.learnerId, pct: 101 }],
  });
  assert.equal(high.body.saved, 0);

  // Another school cannot see, change or fill the exam.
  assert.equal((await other.patch(`/api/exams/${first.body.exam.id}`, { weight: 5 })).status, 404);
  assert.equal((await other.del(`/api/exams/${first.body.exam.id}`)).status, 404);
  assert.equal((await other.get(`/api/exams/${first.body.exam.id}/marks?subjectId=${other.subject}`)).status, 404);
  assert.equal((await other.post('/api/exams', { termId: admin.termId, name: 'X', weight: 10 })).status, 404);

  const stranger = newClient();
  assert.ok([401, 403].includes((await stranger.get('/api/exams')).status));
});

test('a term can have at most eight exams', async () => {
  const admin = await school('Exam Four School', 'admin@examfour.ac.ke');
  for (let i = 1; i <= 8; i += 1) {
    assert.equal((await admin.post('/api/exams', { termId: admin.termId, name: `Exam ${i}`, weight: 10 })).status, 200);
  }
  assert.equal((await admin.post('/api/exams', { termId: admin.termId, name: 'Exam 9', weight: 10 })).status, 400);
});
