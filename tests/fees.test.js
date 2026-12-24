import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';
import { hashPassword } from '../server/auth.js';
import { applyBursary, cleanFeeItems, defaultItems } from '../server/fees.js';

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
  const boot = await client.get('/api/bootstrap');
  client.grade7 = boot.body.classes.find((c) => c.name === 'Grade 7').id;
  return client;
}

const sum = (items) => items.reduce((n, i) => n + i.amount, 0);

test('the default fees are unchanged', () => {
  assert.equal(sum(defaultItems('CBE')), 22500);
  assert.equal(sum(defaultItems('8-4-4')), 28500);
});

test('fee items are checked', () => {
  assert.throws(() => cleanFeeItems([]));
  assert.throws(() => cleanFeeItems('x'));
  assert.throws(() => cleanFeeItems([{ description: '', amount: 10 }]));
  assert.throws(() => cleanFeeItems([{ description: 'Tuition', amount: 10.5 }]));
  assert.throws(() => cleanFeeItems([{ description: 'Tuition', amount: -1 }]));
  assert.throws(() => cleanFeeItems([{ description: 'Tuition', amount: 0 }]));
  assert.throws(() => cleanFeeItems(Array.from({ length: 13 }, (_, i) => ({ description: `Item ${i}`, amount: 1 }))));
  assert.deepEqual(cleanFeeItems([{ description: ' Tuition ', amount: 10000, extra: 1 }]), [{ description: 'Tuition', amount: 10000 }]);
});

test('a bursary takes a percentage off every item', () => {
  const items = [{ description: 'Tuition', amount: 18000 }, { description: 'Lunch', amount: 4500 }];
  assert.deepEqual(applyBursary(items, 50), [{ description: 'Tuition', amount: 9000 }, { description: 'Lunch', amount: 2250 }]);
  assert.equal(sum(applyBursary(items, 100)), 0);
  assert.deepEqual(applyBursary(items, 0), items);
});

test('a class fee structure sets the invoice of the next learner', async () => {
  const admin = await school('Fee One School', 'admin@feeone.ac.ke');
  const before = await admin.post('/api/learners', { name: 'Amina Achieng', classId: admin.grade7 });
  assert.equal(before.body.invoice.total, 22500);

  const list = await admin.get('/api/fee-structures');
  assert.equal(list.status, 200);
  assert.equal(list.body.classes.find((c) => c.id === admin.grade7).custom, false);

  const saved = await admin.put(`/api/fee-structures/${admin.grade7}`, {
    items: [{ description: 'Tuition', amount: 30000 }, { description: 'Boarding', amount: 10000 }],
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const after = await admin.post('/api/learners', { name: 'Brian Otieno', classId: admin.grade7 });
  assert.equal(after.body.invoice.total, 40000);
  const inv = await admin.get(`/api/invoices?learnerId=${after.body.learner.id}`);
  assert.deepEqual(inv.body.invoices[0].items.map((i) => i.description).sort(), ['Boarding', 'Tuition']);

  // The earlier learner's invoice is untouched.
  const old = await admin.get(`/api/invoices?learnerId=${before.body.learner.id}`);
  assert.equal(old.body.invoices[0].total, 22500);

  assert.equal((await admin.del(`/api/fee-structures/${admin.grade7}`)).status, 200);
  const reset = await admin.post('/api/learners', { name: 'Cynthia Wanjiru', classId: admin.grade7 });
  assert.equal(reset.body.invoice.total, 22500);
});

test('bad fee structures are refused', async () => {
  const admin = await school('Fee Bad School', 'admin@feebad.ac.ke');
  assert.equal((await admin.put(`/api/fee-structures/${admin.grade7}`, { items: [] })).status, 400);
  assert.equal((await admin.put(`/api/fee-structures/${admin.grade7}`, { items: [{ description: 'Tuition', amount: 1.5 }] })).status, 400);
  assert.equal((await admin.put('/api/fee-structures/not-an-id', { items: [{ description: 'Tuition', amount: 10 }] })).status, 404);
});

test('a bursary reduces an unpaid invoice, and is removable', async () => {
  const admin = await school('Bur One School', 'admin@burone.ac.ke');
  const made = await admin.post('/api/learners', { name: 'Amina Achieng', classId: admin.grade7 });
  const id = made.body.learner.id;

  const granted = await admin.put(`/api/bursaries/${id}`, { percent: 50, note: 'Sponsor' });
  assert.equal(granted.status, 200, JSON.stringify(granted.body));
  assert.equal(granted.body.invoiceUpdated, true);
  assert.equal((await admin.get(`/api/invoices?learnerId=${id}`)).body.invoices[0].total, 11250);
  const listed = await admin.get('/api/bursaries');
  assert.equal(listed.body.bursaries[0].percent, 50);

  assert.equal((await admin.del(`/api/bursaries/${id}`)).status, 200);
  assert.equal((await admin.get(`/api/invoices?learnerId=${id}`)).body.invoices[0].total, 22500);
});

test('a bursary never rewrites an invoice that already has a payment', async () => {
  const admin = await school('Bur Paid School', 'admin@burpaid.ac.ke');
  const made = await admin.post('/api/learners', { name: 'Amina Achieng', classId: admin.grade7 });
  const id = made.body.learner.id;
  const pay = await admin.post(`/api/invoices/${made.body.invoice.id}/payments`, { amount: 1000, method: 'Cash', reference: 'RCPT1' });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));

  const granted = await admin.put(`/api/bursaries/${id}`, { percent: 50 });
  assert.equal(granted.status, 200);
  assert.equal(granted.body.invoiceUpdated, false);
  assert.equal((await admin.get(`/api/invoices?learnerId=${id}`)).body.invoices[0].total, 22500);
});

test('bursary and structure input is checked and stays inside the school', async () => {
  const one = await school('Bur Iso One', 'admin@buriso1.ac.ke');
  const two = await school('Bur Iso Two', 'admin@buriso2.ac.ke');
  const made = await one.post('/api/learners', { name: 'Amina Achieng', classId: one.grade7 });
  const id = made.body.learner.id;

  assert.equal((await one.put(`/api/bursaries/${id}`, { percent: 0 })).status, 400);
  assert.equal((await one.put(`/api/bursaries/${id}`, { percent: 101 })).status, 400);
  assert.equal((await one.put(`/api/bursaries/${id}`, { percent: 10.5 })).status, 400);
  assert.equal((await two.put(`/api/bursaries/${id}`, { percent: 10 })).status, 404);
  assert.equal((await two.put(`/api/fee-structures/${one.grade7}`, { items: [{ description: 'Tuition', amount: 10 }] })).status, 404);
  assert.deepEqual((await two.get('/api/bursaries')).body.bursaries, []);
});

test('a teacher cannot see or change fee structures or bursaries', async () => {
  const admin = await school('Fee Role School', 'admin@feerole.ac.ke');
  const hash = await hashPassword('demo12345');
  await handle.pool.query(
    'insert into users (school_id, email, password_hash, role, name) values ($1,$2,$3,$4,$5)',
    [admin.schoolId, 'teacher@feerole.ac.ke', hash, 'teacher', 'T']
  );
  const teacher = newClient();
  assert.equal((await teacher.post('/api/auth/login', { email: 'teacher@feerole.ac.ke', password: 'demo12345' })).status, 200);
  assert.equal((await teacher.get('/api/fee-structures')).status, 403);
  assert.equal((await teacher.get('/api/bursaries')).status, 403);
  assert.equal((await teacher.put(`/api/fee-structures/${admin.grade7}`, { items: [{ description: 'Tuition', amount: 10 }] })).status, 403);
});
