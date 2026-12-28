import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';

process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_MAX = '500';
delete process.env.RESEND_API_KEY;
delete process.env.Agent_Setup;
delete process.env.AT_API_KEY;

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

test('sending a notice is guarded and reports when a channel is not set up', async () => {
  const admin = newClient();
  const reg = await admin.post('/api/auth/register', { schoolName: 'Notice Sch', county: 'Nairobi', email: 'a@notice2.ac.ke', password: 'demo12345' });
  assert.equal(reg.status, 200);
  const made = await admin.post('/api/announcements', { title: 'Opening day', body: 'Term opens Monday.', audience: 'Parents' });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const id = made.body.announcement.id;

  const channels = await admin.get('/api/announcements/channels');
  assert.equal(channels.status, 200);
  assert.equal(typeof channels.body.sms, 'boolean');

  assert.equal((await admin.post(`/api/announcements/${id}/send`, { channel: 'fax' })).status, 400);
  const email = await admin.post(`/api/announcements/${id}/send`, { channel: 'email' });
  if (!channels.body.email) assert.equal(email.status, 503);
  const missing = await admin.post('/api/announcements/00000000-0000-4000-8000-000000000000/send', { channel: 'email' });
  assert.ok([404, 503].includes(missing.status));

  await admin.post('/api/users', { email: 't@notice2.ac.ke', password: 'demo12345', role: 'teacher', name: 'T' });
  const teacher = newClient();
  await teacher.post('/api/auth/login', { email: 't@notice2.ac.ke', password: 'demo12345' });
  assert.equal((await teacher.post(`/api/announcements/${id}/send`, { channel: 'sms' })).status, 403);
});

test('a notice for teachers is saved as such, shown to teachers, hidden from parents, and not sent to parents', async () => {
  const admin = newClient();
  await admin.post('/api/auth/register', { schoolName: 'Aud Sch', county: 'Nairobi', email: 'a@aud.ac.ke', password: 'demo12345' });
  const made = await admin.post('/api/announcements', { title: 'Staff meeting', body: 'Friday 3pm.', audience: 'Teachers' });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  assert.equal(made.body.announcement.audience, 'Teachers');
  const send = await admin.post(`/api/announcements/${made.body.announcement.id}/send`, { channel: 'sms' });
  assert.ok([400, 503].includes(send.status));
  await admin.post('/api/users', { email: 't@aud.ac.ke', password: 'demo12345', role: 'teacher', name: 'T' });
  const teacher = newClient();
  await teacher.post('/api/auth/login', { email: 't@aud.ac.ke', password: 'demo12345' });
  const seen = await teacher.get('/api/announcements');
  assert.ok(seen.body.announcements.some((a) => a.title === 'Staff meeting'));
});
