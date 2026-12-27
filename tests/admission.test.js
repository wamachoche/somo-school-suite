import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';

process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_MAX = '500';

const YEAR_TWO = String(new Date().getFullYear()).slice(2);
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
  client.grade7 = boot.body.classes.find((c) => c.name === 'Grade 7').id;
  return client;
}

test('a new school starts with the SOM prefix', async () => {
  const admin = await school('Prefix Default School', 'admin@prefixdefault.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  assert.equal(boot.body.school.admPrefix, 'SOM');
  const first = await admin.post('/api/learners', { name: 'Amina Achieng', classId: admin.grade7 });
  assert.equal(first.body.learner.adm, `SOM/${YEAR_TWO}/001`);
});

test('a school can choose its own prefix and numbering continues from 001', async () => {
  const admin = await school('Prefix Own School', 'admin@prefixown.ac.ke');
  const old = await admin.post('/api/learners', { name: 'Amina Achieng', classId: admin.grade7 });
  assert.equal(old.body.learner.adm, `SOM/${YEAR_TWO}/001`);

  const saved = await admin.put('/api/school/admission-prefix', { prefix: ' ngo ' });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.prefix, 'NGO');

  const boot = await admin.get('/api/bootstrap');
  assert.equal(boot.body.school.admPrefix, 'NGO');

  const next = await admin.post('/api/learners', { name: 'Brian Otieno', classId: admin.grade7 });
  assert.equal(next.body.learner.adm, `NGO/${YEAR_TWO}/001`);
  const after = await admin.post('/api/learners', { name: 'Cynthia Wanjiru', classId: admin.grade7 });
  assert.equal(after.body.learner.adm, `NGO/${YEAR_TWO}/002`);

  // The first learner keeps the number they were given.
  const list = await admin.get('/api/learners');
  assert.ok(list.body.learners.some((l) => l.adm === `SOM/${YEAR_TWO}/001`));
});

test('a prefix of one school does not change another school', async () => {
  const a = await school('Prefix School A', 'admin@prefixa.ac.ke');
  const b = await school('Prefix School B', 'admin@prefixb.ac.ke');
  assert.equal((await a.put('/api/school/admission-prefix', { prefix: 'AAA' })).status, 200);
  const made = await b.post('/api/learners', { name: 'Dennis Kamau', classId: b.grade7 });
  assert.equal(made.body.learner.adm, `SOM/${YEAR_TWO}/001`);
});

test('a bad prefix is refused and nobody signed out can set one', async () => {
  const admin = await school('Prefix Bad School', 'admin@prefixbad.ac.ke');
  for (const prefix of ['', 'A', 'TOOLONG7', '1AB', 'AB/C', 'A B', '.*']) {
    const res = await admin.put('/api/school/admission-prefix', { prefix });
    assert.equal(res.status, 400, prefix);
  }
  const boot = await admin.get('/api/bootstrap');
  assert.equal(boot.body.school.admPrefix, 'SOM');

  const stranger = newClient();
  const res = await stranger.put('/api/school/admission-prefix', { prefix: 'HAX' });
  assert.ok([401, 403].includes(res.status), String(res.status));
});

test('a bulk import uses the school prefix', async () => {
  const admin = await school('Prefix Import School', 'admin@prefiximport.ac.ke');
  await admin.put('/api/school/admission-prefix', { prefix: 'IMP' });
  const res = await admin.post('/api/learners/bulk', {
    learners: [
      { name: 'Eva Njeri', classId: admin.grade7 },
      { name: 'Faith Mwende', classId: admin.grade7 },
    ],
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.created, 2);
  const list = await admin.get('/api/learners');
  const adms = list.body.learners.map((l) => l.adm).filter((a) => a.startsWith('IMP/')).sort();
  assert.deepEqual(adms, [`IMP/${YEAR_TWO}/001`, `IMP/${YEAR_TWO}/002`]);
});
