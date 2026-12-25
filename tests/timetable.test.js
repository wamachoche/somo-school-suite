import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';
import { hashPassword } from '../server/auth.js';
import { DAYS, PERIODS, isBreak, buildTimetable } from '../src/lib/schedule.js';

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
  client.schoolId = res.body.school.id;
  return client;
}

const sampleGrid = () => buildTimetable(['Maths', 'English', 'Science'], 5);

test('an admin saves a timetable and reads it back', async () => {
  const client = await school('Tt One School', 'admin@ttone.ac.ke');
  const empty = await client.get('/api/timetable');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.timetables, {});

  const grid = sampleGrid();
  const saved = await client.put('/api/timetable/g7', { grid });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const read = await client.get('/api/timetable');
  assert.deepEqual(read.body.timetables.g7.grid, grid);

  // Saving again replaces it; there is still one row for the class.
  const again = await client.put('/api/timetable/g7', { grid: buildTimetable(['Maths', 'Art'], 9) });
  assert.equal(again.status, 200);
  const rows = await handle.pool.query("select count(*)::int as n from timetables where class_key = 'g7'");
  assert.equal(rows.rows[0].n, 1);
});

test('a timetable is private to its school', async () => {
  const one = await school('Tt Priv One', 'admin@ttpriv1.ac.ke');
  const two = await school('Tt Priv Two', 'admin@ttpriv2.ac.ke');
  await one.put('/api/timetable/g8', { grid: sampleGrid() });
  const mine = await two.get('/api/timetable');
  assert.deepEqual(mine.body.timetables, {});
});

test('a malformed timetable or class is refused', async () => {
  const client = await school('Tt Bad School', 'admin@ttbad.ac.ke');
  const notGrid = await client.put('/api/timetable/g7', { grid: 'nope' });
  assert.equal(notGrid.status, 400);

  const short = sampleGrid();
  short.Monday = short.Monday.slice(0, 3);
  assert.equal((await client.put('/api/timetable/g7', { grid: short })).status, 400);

  const blank = sampleGrid();
  const lesson = PERIODS.findIndex((_, i) => !isBreak(i));
  blank[DAYS[0]][lesson] = { subject: '   ' };
  assert.equal((await client.put('/api/timetable/g7', { grid: blank })).status, 400);

  const badKey = await client.put('/api/timetable/Bad_Key', { grid: sampleGrid() });
  assert.equal(badKey.status, 400);
});

test('a teacher can read the timetable but not change it', async () => {
  const admin = await school('Tt Role School', 'admin@ttrole.ac.ke');
  await admin.put('/api/timetable/g7', { grid: sampleGrid() });
  const hash = await hashPassword('demo12345');
  await handle.pool.query(
    'insert into users (school_id, email, password_hash, role, name) values ($1,$2,$3,$4,$5)',
    [admin.schoolId, 'teacher@ttrole.ac.ke', hash, 'teacher', 'T']
  );
  const teacher = newClient();
  const login = await teacher.post('/api/auth/login', { email: 'teacher@ttrole.ac.ke', password: 'demo12345' });
  assert.equal(login.status, 200);
  assert.equal((await teacher.get('/api/timetable')).status, 200);
  assert.equal((await teacher.put('/api/timetable/g7', { grid: sampleGrid() })).status, 403);
});
