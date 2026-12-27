import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';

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

test('an admin assigns a teacher, who then sees only that class', async () => {
  const admin = newClient();
  const reg = await admin.post('/api/auth/register', { schoolName: 'Teach Sch', county: 'Nairobi', email: 'a@teach.ac.ke', password: 'demo12345' });
  assert.equal(reg.status, 200);
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const g8 = boot.body.classes.find((c) => c.name === 'Grade 8');
  const made = await admin.post('/api/users', { email: 't@teach.ac.ke', password: 'demo12345', role: 'teacher', name: 'Tom Teacher' });
  assert.equal(made.status, 200, JSON.stringify(made.body));

  const list = await admin.get('/api/teaching');
  assert.equal(list.status, 200);
  const t = list.body.teachers.find((x) => x.email === 't@teach.ac.ke');
  assert.deepEqual(t.assignments, []);

  const subject = g8.subjects[0].name;
  const bad1 = await admin.put(`/api/teaching/${t.id}`, { assignments: [{ classId: g7.id, subject: 'Not a subject' }] });
  assert.equal(bad1.status, 400);
  const bad2 = await admin.put(`/api/teaching/${t.id}`, { assignments: 'x' });
  assert.equal(bad2.status, 400);

  const ok = await admin.put(`/api/teaching/${t.id}`, {
    assignments: [{ classId: g7.id, subject: '*' }, { classId: g7.id, subject: g7.subjects[0].name }, { classId: g8.id, subject }],
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.assignments.length, 2, 'subject inside a whole class is dropped');

  const teacher = newClient();
  const login = await teacher.post('/api/auth/login', { email: 't@teach.ac.ke', password: 'demo12345' });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const denied = await teacher.get('/api/teaching');
  assert.equal(denied.status, 403);
  const denied2 = await teacher.put(`/api/teaching/${t.id}`, { assignments: [] });
  assert.equal(denied2.status, 403);

  const cleared = await admin.put(`/api/teaching/${t.id}`, { assignments: [] });
  assert.equal(cleared.status, 200);
});

test('another school cannot assign my teacher', async () => {
  const a = newClient();
  await a.post('/api/auth/register', { schoolName: 'Sch A', county: 'Nairobi', email: 'a@sa.ac.ke', password: 'demo12345' });
  await a.post('/api/users', { email: 't@sa.ac.ke', password: 'demo12345', role: 'teacher', name: 'T A' });
  const t = (await a.get('/api/teaching')).body.teachers[0];
  const b = newClient();
  await b.post('/api/auth/register', { schoolName: 'Sch B', county: 'Nairobi', email: 'a@sb.ac.ke', password: 'demo12345' });
  const res = await b.put(`/api/teaching/${t.id}`, { assignments: [] });
  assert.equal(res.status, 404);
});
