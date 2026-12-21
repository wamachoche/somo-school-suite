// Security tests: signed-out access, CORS, CSRF, session rules, school and
// role boundaries, headers and the browser-only demo.
// Run with: npm test
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { hashPassword } from '../server/auth.js';

process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_MAX = '500';
process.env.ALLOWED_ORIGIN = 'https://site.example';

const PASSWORD = 'demo12345';
const SITE = 'https://site.example';

let db;
let app;
let handle;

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
  for (const entry of classes) {
    await db.query('insert into staff_classes (user_id, class_id, subject) values ($1, $2, $3)', [
      rows[0].id,
      entry.classId,
      entry.subject || '*',
    ]);
  }
  return rows[0].id;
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

// ---------- signed out ----------

test('every private endpoint answers 401 when signed out', async () => {
  const client = newClient();
  const reads = [
    '/api/bootstrap',
    '/api/learners',
    '/api/marks?learnerId=00000000-0000-0000-0000-000000000000&termId=00000000-0000-0000-0000-000000000000',
    '/api/invoices?learnerId=00000000-0000-0000-0000-000000000000',
    '/api/announcements',
    '/api/assessments',
    '/api/audit',
    '/api/security/summary',
    '/api/auth/me',
  ];
  for (const url of reads) {
    const res = await client.get(url);
    assert.equal(res.status, 401, url);
    assert.equal(res.body.error.code, 'not_signed_in', url);
  }
  for (const [method, url] of [
    ['POST', '/api/learners'],
    ['PUT', '/api/marks'],
    ['POST', '/api/invoices'],
    ['POST', '/api/announcements'],
    ['POST', '/api/subjects'],
    ['POST', '/api/auth/logout'],
    ['POST', '/api/auth/password'],
  ]) {
    const res = await client.req(method, url, {});
    assert.equal(res.status, 401, `${method} ${url}`);
  }
});

// ---------- CORS ----------

test('an unrelated origin gets no Access-Control-Allow-Origin', async () => {
  const preflight = await newClient().req('OPTIONS', '/api/bootstrap', undefined, {
    origin: 'https://evil.example',
  });
  assert.equal(preflight.headers['access-control-allow-origin'], undefined);

  const read = await newClient().get('/api/health', { origin: 'https://evil.example' });
  assert.equal(read.headers['access-control-allow-origin'], undefined);

  const allowed = await newClient().get('/api/health', { origin: SITE });
  assert.equal(allowed.headers['access-control-allow-origin'], SITE);
  assert.equal(allowed.headers['access-control-allow-credentials'], 'true');
});

// ---------- CSRF ----------

test('login and register fail without a CSRF token', async () => {
  await registerSchool('Csrf School', 'admin@csrf.ac.ke');

  const noToken = await newClient().post(
    '/api/auth/login',
    { email: 'admin@csrf.ac.ke', password: PASSWORD },
    { csrf: false }
  );
  assert.equal(noToken.status, 403);
  assert.equal(noToken.body.error.code, 'csrf');

  const wrongToken = await newClient().post(
    '/api/auth/login',
    { email: 'admin@csrf.ac.ke', password: PASSWORD },
    { csrf: false, origin: SITE }
  );
  assert.equal(wrongToken.status, 403);

  const register = await newClient().post(
    '/api/auth/register',
    { schoolName: 'No Csrf', county: 'Nairobi', email: 'x@csrf.ac.ke', password: PASSWORD },
    { csrf: false }
  );
  assert.equal(register.status, 403);
});

test('a write from another origin is refused even with a token', async () => {
  const { client } = await login('admin@csrf.ac.ke');
  const res = await client.post('/api/announcements', { title: 'x', body: 'y' }, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'origin');
});

test('a non-JSON write is refused', async () => {
  const { client } = await login('admin@csrf.ac.ke');
  const res = await client.post('/api/announcements', 'title=x&body=y', {
    contentType: 'text/plain',
    origin: SITE,
  });
  assert.equal(res.status, 415);
});

// ---------- cookies and sessions ----------

test('the session cookie is HttpOnly, SameSite and holds an unguessable token', async () => {
  const res = await login('admin@csrf.ac.ke');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const raw = String(res.client.state.lastSetCookie);
  assert.match(raw, /somo_session/);
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  assert.match(raw, /Path=\//i);

  const token = res.client.state.cookies.get('somo_session');
  assert.ok(token && token.length === 64);
  // The token is never in the response body, and it is not sent in a URL.
  assert.ok(!JSON.stringify(res.body).includes(token));
  assert.equal(res.headers.location, undefined);

  const stored = await db.query('select token_hash from sessions where token_hash = $1', [
    // sha256 of the raw token, computed the same way the server does
    (await import('node:crypto')).createHash('sha256').update(token).digest('hex'),
  ]);
  assert.equal(stored.rowCount, 1);
});

test('a new sign-in rotates the session and ends the old one', async () => {
  const first = await login('admin@csrf.ac.ke');
  assert.equal((await first.client.get('/api/bootstrap')).status, 200);

  const second = await login('admin@csrf.ac.ke');
  assert.equal(second.status, 200);
  assert.notEqual(
    second.client.state.cookies.get('somo_session'),
    first.client.state.cookies.get('somo_session')
  );

  const old = await first.client.get('/api/bootstrap');
  assert.equal(old.status, 401, 'the old cookie must not work');
});

test('logout ends the session', async () => {
  const { client } = await login('admin@csrf.ac.ke');
  assert.equal((await client.get('/api/bootstrap')).status, 200);
  assert.equal((await client.post('/api/auth/logout')).status, 200);
  assert.equal((await client.get('/api/bootstrap')).status, 401);
});

test('a password change ends old sessions and the old password', async () => {
  const { client } = await login('admin@csrf.ac.ke');
  const oldToken = client.state.cookies.get('somo_session');

  const changed = await client.post('/api/auth/password', {
    currentPassword: PASSWORD,
    password: 'new-password-99',
  });
  assert.equal(changed.status, 200, JSON.stringify(changed.body));
  assert.notEqual(client.state.cookies.get('somo_session'), oldToken);

  const oldCookie = newClient();
  oldCookie.state.cookies.set('somo_session', oldToken);
  oldCookie.state.cookies.set('somo_csrf', client.state.csrf);
  assert.equal((await oldCookie.get('/api/bootstrap')).status, 401);

  const withNew = await login('admin@csrf.ac.ke', 'new-password-99');
  assert.equal(withNew.status, 200);
  const withOld = await login('admin@csrf.ac.ke', PASSWORD);
  assert.equal(withOld.status, 401);

  // Put the familiar password back for the rest of the file.
  const again = await withNew.client.post('/api/auth/password', {
    currentPassword: 'new-password-99',
    password: PASSWORD,
  });
  assert.equal(again.status, 200);
});

// ---------- school isolation ----------

test('one school cannot read or change another school record', async () => {
  const one = await registerSchool('Isolation One', 'admin@iso1.ac.ke');
  const two = await registerSchool('Isolation Two', 'admin@iso2.ac.ke');

  const boot = await one.client.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const termId = boot.body.currentTerm.id;
  const learner = await one.client.post('/api/learners', { name: 'Rose Wambui', classId: g7.id });
  const learnerId = learner.body.learner.id;
  const invoice = await one.client.get(`/api/invoices?learnerId=${learnerId}`);
  const invoiceId = invoice.body.invoices[0].id;
  const notice = await one.client.post('/api/announcements', { title: 'Private', body: 'Only us' });
  const subjectId = boot.body.classes.find((c) => c.name === 'Grade 7').subjects[0].id;

  assert.equal((await two.client.get(`/api/learners/${learnerId}`)).status, 404);
  assert.equal((await two.client.get(`/api/invoices?learnerId=${learnerId}`)).status, 404);
  assert.equal((await two.client.get(`/api/invoices/${invoiceId}`)).status, 404);
  assert.equal(
    (await two.client.patch(`/api/learners/${learnerId}`, { name: 'Stolen' })).status,
    404
  );
  assert.equal((await two.client.del(`/api/learners/${learnerId}`)).status, 404);
  assert.equal(
    (await two.client.post(`/api/invoices/${invoiceId}/payments`, { amount: 100, reference: 'X1' }))
      .status,
    404
  );
  assert.equal((await two.client.del(`/api/announcements/${notice.body.announcement.id}`)).status, 404);
  assert.equal(
    (await two.client.put('/api/marks', { learnerId, subjectId, termId, pct: 90 })).status,
    404
  );

  // The list endpoints apply the same filter.
  const list = await two.client.get('/api/learners');
  assert.equal(list.body.total, 0);
  assert.equal((await two.client.get('/api/announcements')).body.announcements.length, 0);
  const bootTwo = await two.client.get('/api/bootstrap');
  assert.equal(bootTwo.body.school.id, two.school.id);
});

// ---------- role boundaries ----------

test('each role is limited to its own records and actions', async () => {
  const { client: admin, school } = await registerSchool('Role School', 'admin@role.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const g8 = boot.body.classes.find((c) => c.name === 'Grade 8');
  const termId = boot.body.currentTerm.id;

  const mine = await admin.post('/api/learners', { name: 'Ali Mwinyi', classId: g7.id });
  const other = await admin.post('/api/learners', { name: 'Bella Nyambura', classId: g8.id });

  await makeUser({
    schoolId: school.id,
    role: 'teacher',
    email: 'teacher@role.ac.ke',
    classes: [{ classId: g7.id, subject: 'English' }],
  });
  const parentId = await makeUser({ schoolId: school.id, role: 'parent', email: 'parent@role.ac.ke' });
  const guardian = await db.query('insert into guardians (school_id, user_id) values ($1, $2) returning id', [
    school.id,
    parentId,
  ]);
  await db.query('insert into guardian_learners (guardian_id, learner_id) values ($1, $2)', [
    guardian.rows[0].id,
    mine.body.learner.id,
  ]);
  await makeUser({
    schoolId: school.id,
    role: 'student',
    email: 'student@role.ac.ke',
    learnerId: mine.body.learner.id,
  });

  const teacher = await login('teacher@role.ac.ke');
  const parent = await login('parent@role.ac.ke');
  const student = await login('student@role.ac.ke');

  // Teacher: own class only, no learner edits, no fees, own subject only.
  assert.equal((await teacher.client.get(`/api/learners/${other.body.learner.id}`)).status, 404);
  assert.equal(
    (await teacher.client.patch(`/api/learners/${mine.body.learner.id}`, { name: 'Nope' })).status,
    403
  );
  assert.equal((await teacher.client.get(`/api/invoices?learnerId=${mine.body.learner.id}`)).status, 403);
  assert.equal((await teacher.client.get('/api/audit')).status, 403);

  const marks = await teacher.client.get(`/api/marks?learnerId=${mine.body.learner.id}&termId=${termId}`);
  const maths = marks.body.subjects.find((s) => s.name === 'Mathematics');
  assert.equal(
    (await teacher.client.put('/api/marks', {
      learnerId: mine.body.learner.id,
      subjectId: maths.id,
      termId,
      pct: 70,
    })).status,
    403
  );

  // Parent: linked child only, cannot pay or add learners.
  const ownFees = await parent.client.get(`/api/invoices?learnerId=${mine.body.learner.id}`);
  assert.equal(ownFees.status, 200);
  assert.equal(
    (await parent.client.get(`/api/invoices?learnerId=${other.body.learner.id}`)).status,
    404
  );
  assert.equal(
    (await parent.client.post(`/api/invoices/${ownFees.body.invoices[0].id}/payments`, {
      amount: 100,
      reference: 'P1',
    })).status,
    403
  );
  assert.equal((await parent.client.get('/api/learners')).status, 403);

  // Learner: own marks, no list, no fees.
  assert.equal(
    (await student.client.get(`/api/marks?learnerId=${other.body.learner.id}&termId=${termId}`)).status,
    404
  );
  assert.equal((await student.client.get('/api/learners')).status, 403);
  assert.equal((await student.client.get(`/api/invoices?learnerId=${mine.body.learner.id}`)).status, 403);
});

// ---------- input and errors ----------

test('bad input is refused and errors leak nothing', async () => {
  const { client } = await registerSchool('Input School', 'admin@input.ac.ke');
  const boot = await client.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');

  const badPhone = await client.post('/api/learners', {
    name: 'Test Learner',
    classId: g7.id,
    phone: '<script>alert(1)</script>',
  });
  assert.equal(badPhone.status, 400);

  const badYear = await client.post('/api/learners', {
    name: 'Test Learner',
    classId: g7.id,
    joined: 1200,
  });
  assert.equal(badYear.status, 400);

  const badId = await client.get('/api/learners/not-a-uuid');
  assert.equal(badId.status, 404);
  assert.equal(badId.body.error.code, 'not_found');

  const missing = await client.get('/api/nothing-here');
  assert.equal(missing.status, 404);
  const text = JSON.stringify(missing.body);
  assert.ok(!text.includes('stack'));
  assert.ok(!text.includes('/workspace/'));
  assert.ok(!text.includes('at '));
  assert.ok(!text.includes('password'));
});

test('a failed login is recorded and counted, without naming the email', async () => {
  const { client } = await registerSchool('Monitor School', 'admin@monitor.ac.ke');
  await login('admin@monitor.ac.ke', 'wrong-password');

  const summary = await client.get('/api/security/summary');
  assert.equal(summary.status, 200);
  assert.ok(summary.body.failedLogins >= 1);
  assert.ok(summary.body.logins >= 0);
  assert.ok(!JSON.stringify(summary.body).includes('admin@monitor.ac.ke'));

  const log = await client.get('/api/audit');
  assert.ok(log.body.entries.some((e) => e.action === 'auth.login_failed'));
});

// ---------- response headers ----------

test('security headers are set on every API response', async () => {
  for (const res of [
    await newClient().get('/api/health'),
    await newClient().get('/api/bootstrap'),
  ]) {
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.equal(res.headers['x-frame-options'], 'DENY');
    assert.equal(res.headers['referrer-policy'], 'no-referrer');
    assert.match(res.headers['permissions-policy'], /camera=\(\)/);
    assert.match(res.headers['permissions-policy'], /microphone=\(\)/);
    assert.match(res.headers['permissions-policy'], /geolocation=\(\)/);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.headers['access-control-allow-origin'], undefined, 'no wildcard');
  }
});

// ---------- production cookie shape ----------

test('production cookies are Secure, HttpOnly and SameSite=None', async () => {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const prod = await buildApp({ db });
  try {
    const pre = await prod.inject({ method: 'GET', url: '/api/auth/csrf' });
    const lines = pre.headers['set-cookie'];
    const preLine = Array.isArray(lines) ? lines[0] : lines;
    const token = /somo_csrf=([^;]+)/.exec(preLine)[1];

    const res = await prod.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@monitor.ac.ke', password: PASSWORD },
      headers: {
        cookie: `somo_csrf=${token}`,
        'x-csrf-token': token,
        'content-type': 'application/json',
        origin: SITE,
      },
    });
    assert.equal(res.statusCode, 200, res.body);

    const raw = [].concat(res.headers['set-cookie']).join('\n');
    assert.match(raw, /__Host-somo=/);
    assert.match(raw, /Secure/);
    assert.match(raw, /HttpOnly/i);
    assert.match(raw, /SameSite=None/i);
    assert.match(res.headers['strict-transport-security'] || '', /max-age=/);
  } finally {
    process.env.NODE_ENV = before;
    await prod.close();
  }
});

// ---------- hosting headers and demo ----------

test('the frontend configuration carries the required headers', async () => {
  const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const headers = vercel.headers.find((h) => h.source === '/(.*)').headers;
  const get = (name) => headers.find((h) => h.key.toLowerCase() === name.toLowerCase())?.value || '';
  const csp = get('Content-Security-Policy');

  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /connect-src[^;]*https:\/\/somo-school-suite\.onrender\.com/);
  assert.ok(!csp.includes('unsafe-eval'), 'no unsafe-eval');
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), 'no unsafe-inline scripts');
  assert.equal(get('X-Frame-Options'), 'DENY');
  assert.match(get('Referrer-Policy'), /strict-origin-when-cross-origin|no-referrer/);
  assert.match(get('Permissions-Policy'), /camera=\(\)/);
  assert.match(get('Permissions-Policy'), /microphone=\(\)/);
  assert.match(get('Permissions-Policy'), /geolocation=\(\)/);
  assert.match(get('Strict-Transport-Security'), /max-age=/);
  assert.equal(get('X-Content-Type-Options'), 'nosniff');

  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /frame-ancestors 'none'/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /base-uri 'self'/);
  assert.ok(!html.includes('unsafe-eval'));
});

test('the demo is browser only and cannot call the API', async () => {
  const api = await import('../src/lib/api.js');
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('the demo must not reach the network');
  };
  try {
    api.setDemoMode(true);
    await assert.rejects(() => api.apiRequest('/api/bootstrap'), /browser only/);
    await assert.rejects(() => api.ensureCsrf(), /browser only/);
    assert.equal(calls, 0, 'no request is made in demo mode');
    assert.equal(api.isDemoMode(), true);
    api.setDemoMode(false);
    assert.equal(api.isDemoMode(), false);
  } finally {
    globalThis.fetch = realFetch;
    api.setDemoMode(false);
  }

  const store = await readFile(new URL('../src/lib/store.jsx', import.meta.url), 'utf8');
  assert.match(store, /setDemoMode\(true\)/);
  assert.match(store, /demo: true/);

  const auth = await readFile(new URL('../src/site/Auth.jsx', import.meta.url), 'utf8');
  const openDemo = /const openDemo = \(role\) => \{([\s\S]*?)\};/.exec(auth);
  assert.ok(openDemo, 'openDemo exists');
  assert.ok(!openDemo[1].includes('apiRequest'), 'the demo role never posts to the API');
});
