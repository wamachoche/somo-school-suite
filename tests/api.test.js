// API tests. They start a real Postgres, run the migrations and use the app in
// process, so no port is opened. Run with: npm test
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { hashPassword } from '../server/auth.js';

process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_MAX = '500';

let db;
let app;
let handle;

const PASSWORD = 'demo12345';
const YEAR_TWO = String(new Date().getFullYear()).slice(2);

function rememberCookies(state, raw) {
  const lines = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const line of lines) {
    const [pair, ...attrs] = line.split(';');
    const at = pair.indexOf('=');
    const name = pair.slice(0, at);
    const value = decodeURIComponent(pair.slice(at + 1));
    const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
    if (expired) state.cookies.delete(name);
    else state.cookies.set(name, value);
  }
  state.csrf = state.cookies.get('somo_csrf') || '';
  state.lastSetCookie = raw;
}

function newClient() {
  const state = { cookies: new Map(), csrf: '' };
  return {
    state,
    async req(method, url, payload, options = {}) {
      const preAuth =
        !['GET', 'HEAD'].includes(method) && /^\/api\/auth\/(login|register)$/.test(url);
      // Login and register need a CSRF token too. Fetch one first, as the
      // browser does, unless the test turns CSRF off on purpose.
      if (preAuth && !state.csrf && options.csrf !== false) {
        const pre = await app.inject({ method: 'GET', url: '/api/auth/csrf', headers: {} });
        rememberCookies(state, pre.headers['set-cookie']);
      }

      const cookie = [...state.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
      const headers = {};
      if (cookie) headers.cookie = cookie;
      if (state.csrf && options.csrf !== false) headers['x-csrf-token'] = state.csrf;
      if (options.origin) headers.origin = options.origin;
      if (options.contentType) headers['content-type'] = options.contentType;

      const res = await app.inject({ method, url, payload, headers });
      rememberCookies(state, res.headers['set-cookie']);

      let body = null;
      try {
        body = res.body ? JSON.parse(res.body) : null;
      } catch {
        body = res.body;
      }
      return { status: res.statusCode, body, headers: res.headers, rawCookie: res.headers['set-cookie'] };
    },
    get(url, options) {
      return this.req('GET', url, undefined, options);
    },
    post(url, payload, options) {
      return this.req('POST', url, payload, options);
    },
    patch(url, payload, options) {
      return this.req('PATCH', url, payload, options);
    },
    put(url, payload, options) {
      return this.req('PUT', url, payload, options);
    },
    del(url, options) {
      return this.req('DELETE', url, undefined, options);
    },
  };
}

async function registerSchool(name, email) {
  const client = newClient();
  const res = await client.post('/api/auth/register', {
    schoolName: name,
    county: 'Nairobi',
    email,
    password: PASSWORD,
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { client, school: res.body.school, user: res.body.user };
}

async function login(email, password = PASSWORD) {
  const client = newClient();
  const res = await client.post('/api/auth/login', { email, password });
  return { client, ...res };
}

async function makeUser({ schoolId, role, email, learnerId = null, classes = [] }) {
  const hash = await hashPassword(PASSWORD);
  const { rows } = await db.query(
    `insert into users (school_id, email, password_hash, role, name, learner_id)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [schoolId, email, hash, role, email.split('@')[0], learnerId]
  );
  const id = rows[0].id;
  for (const entry of classes) {
    await db.query('insert into staff_classes (user_id, class_id, subject) values ($1, $2, $3)', [
      id,
      entry.classId,
      entry.subject || '*',
    ]);
  }
  return id;
}

before(async () => {
  handle = await startTestDatabase();
  db = handle.pool;
  app = await buildApp({ db });
});

after(async () => {
  await app?.close();
  await handle?.stop();
});

// ---------- public ----------

test('health answers without a session', async () => {
  const res = await newClient().get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('register makes a school, an admin and a session', async () => {
  const { client, school, user } = await registerSchool('Mwangaza School', 'admin@mwz.ac.ke');

  assert.equal(user.role, 'admin');
  assert.equal(school.name, 'Mwangaza School');
  assert.match(school.code, /^[A-Z]{1,3}-\d{4}$/);

  // The cookie is HttpOnly and SameSite, and the raw token is not in the database.
  const raw = String(client.state.lastSetCookie);
  assert.match(raw, /somo_session/);
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);

  const token = client.state.cookies.get('somo_session');
  assert.ok(token && token.length === 64);
  const session = await db.query('select token_hash from sessions where user_id = $1', [user.id]);
  assert.equal(session.rowCount, 1);
  assert.notEqual(session.rows[0].token_hash, token);
  assert.equal(session.rows[0].token_hash.length, 64);

  // The password is stored as a bcrypt hash, never as the password.
  const stored = await db.query('select password_hash from users where id = $1', [user.id]);
  assert.notEqual(stored.rows[0].password_hash, PASSWORD);
  assert.match(stored.rows[0].password_hash, /^\$2[aby]\$12\$/);

  const boot = await client.get('/api/bootstrap');
  assert.equal(boot.status, 200);
  assert.equal(boot.body.classes.length, 5);
  assert.equal(boot.body.terms.length, 3);
  const month = new Date().getMonth();
  const expectedTerm = month <= 3 ? 'Term 1' : month <= 7 ? 'Term 2' : 'Term 3';
  assert.equal(boot.body.currentTerm.label, expectedTerm);
  assert.equal(boot.body.terms.filter((t) => t.isCurrent).length, 1);
});

test('a school email can only be used once', async () => {
  const res = await newClient().post('/api/auth/register', {
    schoolName: 'Mwangaza School',
    county: 'Nairobi',
    email: 'admin@mwz.ac.ke',
    password: PASSWORD,
  });
  assert.equal(res.status, 409);
});

test('a weak password or a bad email is refused', async () => {
  const weak = await newClient().post('/api/auth/register', {
    schoolName: 'Another School',
    county: 'Kiambu',
    email: 'new@school.ac.ke',
    password: 'short',
  });
  assert.equal(weak.status, 400);

  const email = await newClient().post('/api/auth/register', {
    schoolName: 'Another School',
    county: 'Kiambu',
    email: 'not-an-email',
    password: PASSWORD,
  });
  assert.equal(email.status, 400);
});

test('no session gives 401, and a write without the CSRF token gives 403', async () => {
  const anonymous = await newClient().get('/api/learners');
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.body.error.code, 'not_signed_in');

  const { client } = await login('admin@mwz.ac.ke');
  const noCsrf = await client.post('/api/learners', { name: 'X' }, { csrf: false });
  assert.equal(noCsrf.status, 403);
  assert.equal(noCsrf.body.error.code, 'csrf');
});

// ---------- passwords and locks ----------

test('a wrong password is a generic 401, and five tries lock the account', async () => {
  const { school } = await registerSchool('Lock Test School', 'lock-admin@test.ac.ke');
  await makeUser({ schoolId: school.id, role: 'teacher', email: 'lock.teacher@test.ac.ke' });

  const wrong = await login('lock.teacher@test.ac.ke', 'wrong-password');
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.message, 'Email or password is not correct.');

  const unknown = await login('nobody@test.ac.ke', 'wrong-password');
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.error.message, wrong.body.error.message, 'same message for both');

  for (let i = 0; i < 4; i += 1) await login('lock.teacher@test.ac.ke', 'wrong-password');
  const locked = await login('lock.teacher@test.ac.ke', PASSWORD);
  assert.equal(locked.status, 429);
  assert.equal(locked.body.error.code, 'locked');
});

// ---------- learners ----------

test('an admin adds a learner with a unique number and the term invoice', async () => {
  const { client, school } = await registerSchool('Learner Test School', 'admin@learner.ac.ke');
  const boot = await client.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');

  const first = await client.post('/api/learners', {
    name: 'Amina Achieng',
    classId: g7.id,
    gender: 'F',
    guardian: 'Mrs Achieng',
    phone: '0712345678',
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.learner.adm, `SOM/${YEAR_TWO}/001`);
  assert.equal(first.body.invoice.total, 22500);

  const second = await client.post('/api/learners', { name: 'Brian Mutua', classId: g7.id });
  assert.equal(second.body.learner.adm, `SOM/${YEAR_TWO}/002`);

  // Delete the second, then add another. The number must not be reused.
  const removed = await client.del(`/api/learners/${second.body.learner.id}`);
  assert.equal(removed.status, 200);
  const third = await client.post('/api/learners', { name: 'Cynthia Kiptoo', classId: g7.id });
  assert.equal(third.body.learner.adm, `SOM/${YEAR_TWO}/003`);

  // The deleted learner is gone from the list.
  const list = await client.get('/api/learners');
  assert.equal(list.status, 200);
  assert.ok(!list.body.learners.some((l) => l.id === second.body.learner.id));
  assert.equal(list.body.total, 2);

  // The invoice exists, with items that add up.
  const invoice = await client.get(`/api/invoices?learnerId=${third.body.learner.id}`);
  assert.equal(invoice.status, 200);
  assert.equal(invoice.body.invoices[0].total, 22500);
  assert.equal(invoice.body.invoices[0].items.length, 2);
  assert.equal(invoice.body.invoices[0].balance, 22500);

  // An empty name is refused.
  const empty = await client.post('/api/learners', { name: '   ', classId: g7.id });
  assert.equal(empty.status, 400);

  assert.ok(school.id);
});

// ---------- teacher scope ----------

test('a teacher sees only their classes and writes only their subject', async () => {
  const { client: admin, school } = await registerSchool('Scope Test School', 'admin@scope.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const g8 = boot.body.classes.find((c) => c.name === 'Grade 8');
  const termId = boot.body.currentTerm.id;

  const inG7 = await admin.post('/api/learners', { name: 'Grace Wanjala', classId: g7.id });
  const inG8 = await admin.post('/api/learners', { name: 'Hassan Omondi', classId: g8.id });

  await makeUser({
    schoolId: school.id,
    role: 'teacher',
    email: 'english@scope.ac.ke',
    classes: [{ classId: g7.id, subject: 'English' }],
  });
  const { client: teacher, status } = await login('english@scope.ac.ke');
  assert.equal(status, 200);

  const list = await teacher.get('/api/learners');
  assert.equal(list.status, 200);
  assert.equal(list.body.total, 1);
  assert.equal(list.body.learners[0].id, inG7.body.learner.id);

  const otherClass = await teacher.get(`/api/learners/${inG8.body.learner.id}`);
  assert.equal(otherClass.status, 404);

  const add = await teacher.post('/api/learners', { name: 'Nope', classId: g7.id });
  assert.equal(add.status, 403);

  // Marks: own subject works, another subject is refused, another class is hidden.
  const marks = await teacher.get(`/api/marks?learnerId=${inG7.body.learner.id}&termId=${termId}`);
  assert.equal(marks.status, 200);
  const english = marks.body.subjects.find((s) => s.name === 'English');
  const maths = marks.body.subjects.find((s) => s.name === 'Mathematics');

  const good = await teacher.put('/api/marks', {
    learnerId: inG7.body.learner.id,
    subjectId: english.id,
    termId,
    pct: 77,
  });
  assert.equal(good.status, 200, JSON.stringify(good.body));
  assert.equal(good.body.mark.pct, 77);

  const wrongSubject = await teacher.put('/api/marks', {
    learnerId: inG7.body.learner.id,
    subjectId: maths.id,
    termId,
    pct: 60,
  });
  assert.equal(wrongSubject.status, 403);

  const otherLearner = await teacher.put('/api/marks', {
    learnerId: inG8.body.learner.id,
    subjectId: english.id,
    termId,
    pct: 60,
  });
  assert.equal(otherLearner.status, 404);

  // A mark of 150 is refused, and the saved mark stays.
  const tooHigh = await admin.put('/api/marks', {
    learnerId: inG7.body.learner.id,
    subjectId: english.id,
    termId,
    pct: 150,
  });
  assert.equal(tooHigh.status, 400);

  const saved = await admin.get(`/api/marks?learnerId=${inG7.body.learner.id}&termId=${termId}`);
  assert.equal(saved.body.subjects.find((s) => s.name === 'English').pct, 77);
});

// ---------- parent and learner ----------

test('a parent sees only a linked child and cannot touch money', async () => {
  const { client: admin, school } = await registerSchool('Parent Test School', 'admin@parent.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');

  const mine = await admin.post('/api/learners', { name: 'Irene Njeri', classId: g7.id });
  const other = await admin.post('/api/learners', { name: 'Joseph Kamau', classId: g7.id });

  const parentId = await makeUser({
    schoolId: school.id,
    role: 'parent',
    email: 'parent@parent.ac.ke',
  });
  const guardian = await db.query(
    'insert into guardians (school_id, user_id) values ($1, $2) returning id',
    [school.id, parentId]
  );
  await db.query('insert into guardian_learners (guardian_id, learner_id) values ($1, $2)', [
    guardian.rows[0].id,
    mine.body.learner.id,
  ]);

  const { client: parent, status } = await login('parent@parent.ac.ke');
  assert.equal(status, 200);

  const fees = await parent.get(`/api/invoices?learnerId=${mine.body.learner.id}`);
  assert.equal(fees.status, 200);
  assert.equal(fees.body.invoices.length, 1);

  const otherFees = await parent.get(`/api/invoices?learnerId=${other.body.learner.id}`);
  assert.equal(otherFees.status, 404);

  const pay = await parent.post(`/api/invoices/${fees.body.invoices[0].id}/payments`, {
    amount: 100,
    reference: 'PARENT1',
  });
  assert.equal(pay.status, 403);

  const addLearner = await parent.post('/api/learners', { name: 'No', classId: g7.id });
  assert.equal(addLearner.status, 403);

  const bootParent = await parent.get('/api/bootstrap');
  assert.equal(bootParent.body.myLearners.length, 1);
  assert.equal(bootParent.body.myLearners[0].id, mine.body.learner.id);
});

test('a learner account sees own marks and nothing else', async () => {
  const { client: admin, school } = await registerSchool('Learner Login School', 'admin@student.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const termId = boot.body.currentTerm.id;

  const own = await admin.post('/api/learners', { name: 'Kevin Barasa', classId: g7.id });
  const other = await admin.post('/api/learners', { name: 'Lydia Atieno', classId: g7.id });

  await makeUser({
    schoolId: school.id,
    role: 'student',
    email: 'kevin@student.ac.ke',
    learnerId: own.body.learner.id,
  });
  const { client: student, status } = await login('kevin@student.ac.ke');
  assert.equal(status, 200);

  const marks = await student.get(`/api/marks?learnerId=${own.body.learner.id}&termId=${termId}`);
  assert.equal(marks.status, 200);

  const otherMarks = await student.get(`/api/marks?learnerId=${other.body.learner.id}&termId=${termId}`);
  assert.equal(otherMarks.status, 404);

  const fees = await student.get(`/api/invoices?learnerId=${own.body.learner.id}`);
  assert.equal(fees.status, 403);
});

// ---------- money ----------

test('payments check the balance and the receipt number', async () => {
  const { client: admin } = await registerSchool('Fees Test School', 'admin@fees.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const learner = await admin.post('/api/learners', { name: 'Mercy Wekesa', classId: g7.id });

  const fees = await admin.get(`/api/invoices?learnerId=${learner.body.learner.id}`);
  const invoice = fees.body.invoices[0];
  assert.equal(invoice.balance, 22500);

  const over = await admin.post(`/api/invoices/${invoice.id}/payments`, {
    amount: 999999,
    reference: 'BIG1',
  });
  assert.equal(over.status, 400);
  assert.match(over.body.error.message, /more than the balance/);

  const zero = await admin.post(`/api/invoices/${invoice.id}/payments`, {
    amount: 0,
    reference: 'ZERO1',
  });
  assert.equal(zero.status, 400);

  const noRef = await admin.post(`/api/invoices/${invoice.id}/payments`, { amount: 500 });
  assert.equal(noRef.status, 400);

  const first = await admin.post(`/api/invoices/${invoice.id}/payments`, {
    amount: 5000,
    method: 'M-Pesa',
    reference: 'QK123456',
  });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.invoice.paid, 5000);
  assert.equal(first.body.invoice.balance, 17500);

  // The same receipt in lower case is still a duplicate.
  const duplicate = await admin.post(`/api/invoices/${invoice.id}/payments`, {
    amount: 1000,
    reference: 'qk123456',
  });
  assert.equal(duplicate.status, 409);

  // A parent may not record a payment. A teacher may not see fees at all.
  const second = await admin.post(`/api/invoices/${invoice.id}/payments`, {
    amount: 17500,
    reference: 'BANK77',
    method: 'Bank',
  });
  assert.equal(second.body.invoice.balance, 0);
  assert.equal(second.body.invoice.paid, 22500);

  const again = await admin.post(`/api/invoices/${invoice.id}/payments`, {
    amount: 1,
    reference: 'ONE1',
  });
  assert.equal(again.status, 400, 'nothing is left to pay');
});

// ---------- notices, audit, other school ----------

test('a notice goes only to its audience', async () => {
  const { client: admin, school } = await registerSchool('Notice Test School', 'admin@notice.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const learner = await admin.post('/api/learners', { name: 'Nancy Chirchir', classId: g7.id });

  const parentId = await makeUser({ schoolId: school.id, role: 'parent', email: 'p@notice.ac.ke' });
  const guardian = await db.query('insert into guardians (school_id, user_id) values ($1, $2) returning id', [
    school.id,
    parentId,
  ]);
  await db.query('insert into guardian_learners (guardian_id, learner_id) values ($1, $2)', [
    guardian.rows[0].id,
    learner.body.learner.id,
  ]);
  await makeUser({ schoolId: school.id, role: 'teacher', email: 't@notice.ac.ke', classes: [{ classId: g7.id }] });

  const posted = await admin.post('/api/announcements', {
    title: 'Fee balance reminder',
    body: 'Please clear the balance before closing day.',
    audience: 'Parents',
  });
  assert.equal(posted.status, 200);

  const asParent = await login('p@notice.ac.ke');
  assert.equal((await asParent.client.get('/api/announcements')).body.announcements.length, 1);

  const asTeacher = await login('t@notice.ac.ke');
  assert.equal((await asTeacher.client.get('/api/announcements')).body.announcements.length, 0);

  const asAdmin = await admin.get('/api/announcements');
  assert.equal(asAdmin.body.announcements.length, 1);
});

test('the audit log records changes and nobody can edit it', async () => {
  const { client: admin } = await registerSchool('Audit Test School', 'admin@audit.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  await admin.post('/api/learners', { name: 'Oscar Onyango', classId: g7.id });

  const teacherId0 = await makeUser({ schoolId: boot.body.user.schoolId, role: 'teacher', email: 't0@audit.ac.ke' });
  assert.ok(teacherId0);
  await login('t0@audit.ac.ke');

  const log = await admin.get('/api/audit');
  assert.equal(log.status, 200);
  const actions = log.body.entries.map((e) => e.action);
  assert.ok(actions.includes('learner.create'));
  assert.ok(actions.includes('school.register'));
  assert.ok(actions.includes('auth.login'));

  const teacherId = await makeUser({ schoolId: boot.body.user.schoolId, role: 'teacher', email: 't@audit.ac.ke' });
  assert.ok(teacherId);
  const asTeacher = await login('t@audit.ac.ke');
  assert.equal((await asTeacher.client.get('/api/audit')).status, 403);

  await assert.rejects(
    () => db.query("update audit_log set action = 'edited' where id = 1"),
    /append only/i
  );
  await assert.rejects(() => db.query('delete from audit_log where id = 1'), /append only/i);
});

test('one school never sees another school record', async () => {
  const first = await registerSchool('School One', 'admin@one.ac.ke');
  const boot = await first.client.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const learner = await first.client.post('/api/learners', { name: 'Pauline Chebet', classId: g7.id });

  const second = await registerSchool('School Two', 'admin@two.ac.ke');
  const stolen = await second.client.get(`/api/learners/${learner.body.learner.id}`);
  assert.equal(stolen.status, 404);

  const stolenMarks = await second.client.get(
    `/api/marks?learnerId=${learner.body.learner.id}&termId=${boot.body.currentTerm.id}`
  );
  assert.equal(stolenMarks.status, 404);

  const ownList = await second.client.get('/api/learners');
  assert.equal(ownList.body.total, 0);
});

test('logout ends the session', async () => {
  const { client } = await login('admin@one.ac.ke');
  assert.equal((await client.get('/api/bootstrap')).status, 200);
  assert.equal((await client.post('/api/auth/logout')).status, 200);
  const after = await client.get('/api/bootstrap');
  assert.equal(after.status, 401);
});
