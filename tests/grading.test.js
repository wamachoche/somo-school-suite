import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';
import { hashPassword } from '../server/auth.js';
import { cleanScale, gradeFromMins, defaultMins } from '../src/lib/grading.js';
import { cbeGrade, kcseGrade, setGradeScales } from '../src/lib/seed.js';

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
  setGradeScales({});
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

test('the built-in scales give the same grades as before', () => {
  setGradeScales({});
  const oldCbe = (n) => (n >= 80 ? 'EE' : n >= 65 ? 'ME' : n >= 50 ? 'AE' : 'BE');
  const oldKcse = (n) => {
    const t = [[80, 'A'], [75, 'A-'], [70, 'B+'], [65, 'B'], [60, 'B-'], [55, 'C+'], [50, 'C'], [45, 'C-'], [40, 'D+'], [35, 'D'], [30, 'D-']];
    return (t.find(([min]) => n >= min) || [0, 'E'])[1];
  };
  for (let n = 0; n <= 100; n += 1) {
    assert.equal(cbeGrade(n), oldCbe(n), `CBE ${n}`);
    assert.equal(kcseGrade(n), oldKcse(n), `8-4-4 ${n}`);
  }
  assert.equal(cbeGrade(null), '–');
  assert.equal(kcseGrade(''), '–');
});

test('a school scale moves the boundaries', () => {
  setGradeScales({ CBE: { EE: 90, ME: 70, AE: 40 } });
  assert.equal(cbeGrade(85), 'ME');
  assert.equal(cbeGrade(45), 'AE');
  assert.equal(cbeGrade(39), 'BE');
  setGradeScales({});
  assert.equal(cbeGrade(85), 'EE');
  assert.equal(gradeFromMins('CBE', defaultMins('CBE'), 65), 'ME');
});

test('cleanScale refuses bad scales', () => {
  assert.throws(() => cleanScale('KCSE', {}));
  assert.throws(() => cleanScale('CBE', { EE: 80, ME: 65 }));
  assert.throws(() => cleanScale('CBE', { EE: 80, ME: 80, AE: 50 }));
  assert.throws(() => cleanScale('CBE', { EE: 80, ME: 65, AE: 0 }));
  assert.throws(() => cleanScale('CBE', { EE: 80, ME: 65, AE: '50' }));
  assert.throws(() => cleanScale('CBE', { EE: 80, ME: 65, AE: 50, X: 1 }));
  assert.deepEqual(cleanScale('CBE', { EE: 85, ME: 60, AE: 45 }), { EE: 85, ME: 60, AE: 45 });
});

test('an admin saves a scale; it is read back and stays inside the school', async () => {
  const one = await school('Gr One School', 'admin@grone.ac.ke');
  const two = await school('Gr Two School', 'admin@grtwo.ac.ke');

  const first = await one.get('/api/grading');
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.scales.CBE, { EE: 80, ME: 65, AE: 50 });

  const saved = await one.put('/api/grading/CBE', { mins: { EE: 85, ME: 60, AE: 45 } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual((await one.get('/api/grading')).body.scales.CBE, { EE: 85, ME: 60, AE: 45 });
  assert.deepEqual((await two.get('/api/grading')).body.scales.CBE, { EE: 80, ME: 65, AE: 50 });

  assert.equal((await one.put('/api/grading/CBE', { mins: { EE: 50, ME: 60, AE: 70 } })).status, 400);
  assert.equal((await one.put('/api/grading/KCSE', { mins: { A: 1 } })).status, 400);
});

test('a teacher can read the scale but not change it', async () => {
  const admin = await school('Gr Role School', 'admin@grrole.ac.ke');
  const hash = await hashPassword('demo12345');
  await handle.pool.query(
    'insert into users (school_id, email, password_hash, role, name) values ($1,$2,$3,$4,$5)',
    [admin.schoolId, 'teacher@grrole.ac.ke', hash, 'teacher', 'T']
  );
  const teacher = newClient();
  assert.equal((await teacher.post('/api/auth/login', { email: 'teacher@grrole.ac.ke', password: 'demo12345' })).status, 200);
  assert.equal((await teacher.get('/api/grading')).status, 200);
  assert.equal((await teacher.put('/api/grading/CBE', { mins: { EE: 85, ME: 60, AE: 45 } })).status, 403);
});
