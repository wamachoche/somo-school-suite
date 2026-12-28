import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';
import { canDecideAccess } from '../src/lib/rules.js';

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

test('who may decide', () => {
  assert.equal(canDecideAccess('school_admin', 'teacher', 'medical'), true);
  assert.equal(canDecideAccess('teacher', 'librarian', 'library'), false);
  assert.equal(canDecideAccess('head_teacher', 'teacher', 'medical'), true);
  assert.equal(canDecideAccess('head_teacher', 'teacher', 'inventory'), false, 'not a page the head teacher has');
  assert.equal(canDecideAccess('head_teacher', 'school_admin', 'medical'), false);
});

test('a teacher asks for a page, the admin allows it, then removes it', async () => {
  const admin = newClient();
  await admin.post('/api/auth/register', { schoolName: 'Grant Sch', county: 'Nairobi', email: 'a@grant.ac.ke', password: 'demo12345' });
  await admin.post('/api/users', { email: 't@grant.ac.ke', password: 'demo12345', role: 'teacher', name: 'Tess' });
  const teacher = newClient();
  assert.equal((await teacher.post('/api/auth/login', { email: 't@grant.ac.ke', password: 'demo12345' })).status, 200);

  // Medical is closed to teachers.
  assert.equal((await teacher.get('/api/medical')).status, 403);
  const mine = await teacher.get('/api/access/mine');
  assert.equal(mine.status, 200);
  assert.ok(mine.body.areas.some((a) => a.area === 'medical' && a.status === 'none'));
  assert.ok(!mine.body.areas.some((a) => a.area === 'discipline'), 'a teacher already has discipline');

  assert.equal((await teacher.post('/api/access/request', { area: 'settings' })).status, 400);
  assert.equal((await teacher.post('/api/access/request', { area: 'discipline' })).status, 400);
  const asked = await teacher.post('/api/access/request', { area: 'medical', reason: 'Class nurse duty' });
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
  assert.equal((await teacher.get('/api/medical')).status, 403, 'asking is not enough');

  const waiting = await admin.get('/api/access/requests');
  const req = waiting.body.requests.find((r) => r.area === 'medical');
  assert.equal(req.status, 'requested');
  assert.equal(req.reason, 'Class nurse duty');

  // A teacher cannot decide, not even for themselves.
  assert.equal((await teacher.put(`/api/access/${req.userId}/medical`, { granted: true })).status, 403);

  assert.equal((await admin.put(`/api/access/${req.userId}/medical`, { granted: true })).status, 200);
  assert.equal((await teacher.get('/api/medical')).status, 200, 'allowed now');
  const write = await teacher.post('/api/medical', { learnerId: null, note: 'x' });
  assert.equal(write.status, 403, 'access is read-only');

  assert.equal((await admin.put(`/api/access/${req.userId}/medical`, { granted: false })).status, 200);
  assert.equal((await teacher.get('/api/medical')).status, 403, 'removed again');
});

test('another school cannot touch my teacher, and an admin can grant without a request', async () => {
  const a = newClient();
  await a.post('/api/auth/register', { schoolName: 'G A', county: 'Nairobi', email: 'a@ga.ac.ke', password: 'demo12345' });
  await a.post('/api/users', { email: 't@ga.ac.ke', password: 'demo12345', role: 'teacher', name: 'T' });
  const people = await a.get('/api/access/people');
  const t = people.body.people.find((p) => p.name === 'T');
  assert.ok(t.options.length > 0);
  const b = newClient();
  await b.post('/api/auth/register', { schoolName: 'G B', county: 'Nairobi', email: 'a@gb.ac.ke', password: 'demo12345' });
  assert.equal((await b.put(`/api/access/${t.id}/medical`, { granted: true })).status, 404);
  assert.equal((await a.put(`/api/access/${t.id}/medical`, { granted: true })).status, 200);
  const teacher = newClient();
  await teacher.post('/api/auth/login', { email: 't@ga.ac.ke', password: 'demo12345' });
  const boot = await teacher.get('/api/bootstrap');
  assert.deepEqual(boot.body.user.extraAreas, ['medical']);
});
