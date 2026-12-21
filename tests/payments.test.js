import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { hashPassword } from '../server/auth.js';

process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_MAX = '500';
process.env.MPESA_CONSUMER_KEY = 'test-key';
process.env.MPESA_CONSUMER_SECRET = 'test-secret';
process.env.MPESA_PASSKEY = 'test-passkey';
process.env.MPESA_SHORTCODE = '174379';
process.env.MPESA_CALLBACK_URL = 'https://example.com/api/mpesa/callback';
process.env.AT_USERNAME = 'sandbox';
process.env.AT_API_KEY = 'test-at-key';

let db;
let app;
let handle;

function newClient() {
  const state = { cookies: new Map(), csrf: '' };
  return {
    state,
    async req(method, url, payload, options = {}) {
      const preAuth = !['GET', 'HEAD'].includes(method) && /^\/api\/auth\/(login|register)$/.test(url);
      if (preAuth && !state.csrf && options.csrf !== false) {
        const pre = await app.inject({ method: 'GET', url: '/api/auth/csrf', headers: {} });
        const lines = Array.isArray(pre.headers['set-cookie']) ? pre.headers['set-cookie'] : pre.headers['set-cookie'] ? [pre.headers['set-cookie']] : [];
        for (const line of lines) {
          const [pair] = line.split(';');
          const at = pair.indexOf('=');
          state.cookies.set(pair.slice(0, at), decodeURIComponent(pair.slice(at + 1)));
        }
        state.csrf = state.cookies.get('somo_csrf') || '';
      }
      const cookie = [...state.cookies].map(([n, v]) => `${n}=${v}`).join('; ');
      const headers = {};
      if (cookie) headers.cookie = cookie;
      if (state.csrf && options.csrf !== false) headers['x-csrf-token'] = state.csrf;
      if (options.origin) headers.origin = options.origin;
      if (options.contentType) headers['content-type'] = options.contentType;
      const res = await app.inject({ method, url, payload, headers });
      const setCookie = res.headers['set-cookie'];
      const lines = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
      for (const line of lines) {
        const [pair] = line.split(';');
        const at = pair.indexOf('=');
        const name = pair.slice(0, at);
        const value = decodeURIComponent(pair.slice(at + 1));
        const expired = /max-age=0/i.test(line);
        if (expired) state.cookies.delete(name);
        else state.cookies.set(name, value);
      }
      state.csrf = state.cookies.get('somo_csrf') || state.csrf;
      let body = null;
      try { body = res.body ? JSON.parse(res.body) : null; } catch { body = res.body; }
      return { status: res.statusCode, body };
    },
    get(url, options) { return this.req('GET', url, undefined, options); },
    post(url, payload, options) { return this.req('POST', url, payload, options); },
  };
}

async function registerSchool(name, email) {
  const client = newClient();
  const res = await client.post('/api/auth/register', { schoolName: name, county: 'Nairobi', email, password: 'demo12345' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return { client, school: res.body.school, user: res.body.user };
}

before(async () => {
  handle = await startTestDatabase();
  db = handle.pool;
  app = await buildApp({ db });

  // Mock external providers so tests never hit the network.
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/oauth/v1/generate')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'fake-token' }) };
    }
    if (u.includes('/mpesa/stkpush')) {
      return { ok: true, status: 200, json: async () => ({ CheckoutRequestID: 'ws_CO_TEST_123', MerchantRequestID: 'mr_TEST_123', CustomerMessage: 'Success' }) };
    }
    if (u.includes('africastalking.com')) {
      return { ok: true, status: 200, json: async () => ({ SMSMessageData: { Message: 'Sent' } }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
});

after(async () => {
  await app?.close();
  await handle?.stop();
});

test('mpesa and sms report configured', async () => {
  const { client } = await registerSchool('Pay Test School', 'admin@pay.ac.ke');
  const m = await client.get('/api/mpesa/status');
  assert.equal(m.status, 200);
  assert.equal(m.body.configured, true);
  const s = await client.get('/api/sms/status');
  assert.equal(s.status, 200);
  assert.equal(s.body.configured, true);
});

test('stk push creates a pending transaction', async () => {
  const { client } = await registerSchool('Stk Test School', 'admin@stk.ac.ke');
  const res = await client.post('/api/mpesa/stkpush', { phone: '254712345678', amount: 500, accountReference: 'Fees', description: 'Term 1' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.checkoutRequestId, 'ws_CO_TEST_123');

  const list = await client.get('/api/mpesa/transactions');
  assert.equal(list.status, 200);
  assert.equal(list.body.transactions.length, 1);
  assert.equal(list.body.transactions[0].status, 'pending');
  assert.equal(list.body.transactions[0].phone, '254712345678');
});

test('stk push validates input', async () => {
  const { client } = await registerSchool('Stk Val School', 'admin@stkval.ac.ke');
  const noPhone = await client.post('/api/mpesa/stkpush', { amount: 500 });
  assert.equal(noPhone.status, 400);
  const badAmount = await client.post('/api/mpesa/stkpush', { phone: '254712345678', amount: 0 });
  assert.equal(badAmount.status, 400);
});

test('mpesa callback marks transaction success', async () => {
  const { client } = await registerSchool('Cb Test School', 'admin@cb.ac.ke');
  await client.post('/api/mpesa/stkpush', { phone: '254712345678', amount: 500 });
  const cb = await client.post('/api/mpesa/callback', {
    Body: {
      stkCallback: {
        MerchantRequestID: 'mr_TEST_123',
        CheckoutRequestID: 'ws_CO_TEST_123',
        ResultCode: 0,
        ResultDesc: 'The service request is processed successfully.',
        CallbackMetadata: { Item: [{ Name: 'MpesaReceiptNumber', Value: 'QK12ABC' }] },
      },
    },
  });
  assert.equal(cb.status, 200);
  const list = await client.get('/api/mpesa/transactions');
  assert.equal(list.body.transactions[0].status, 'success');
  assert.equal(list.body.transactions[0].mpesaReceipt, 'QK12ABC');
});

test('mpesa callback marks cancellation', async () => {
  const { client } = await registerSchool('Cb2 Test School', 'admin@cb2.ac.ke');
  await client.post('/api/mpesa/stkpush', { phone: '254712345678', amount: 500 });
  await client.post('/api/mpesa/callback', {
    Body: {
      stkCallback: {
        CheckoutRequestID: 'ws_CO_TEST_123',
        ResultCode: 1032,
        ResultDesc: 'Request cancelled by user.',
      },
    },
  });
  const list = await client.get('/api/mpesa/transactions');
  assert.equal(list.body.transactions[0].status, 'cancelled');
});

test('sms send logs and returns ok', async () => {
  const { client } = await registerSchool('Sms Test School', 'admin@sms.ac.ke');
  const res = await client.post('/api/sms/send', { to: '254712345678', message: 'Hello parents' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const rows = await db.query('select count(*)::int as n from sms_log where message = $1', ['Hello parents']);
  assert.equal(rows.rows[0].n, 1);
});

test('sms send validates input', async () => {
  const { client } = await registerSchool('Sms Val School', 'admin@smsval.ac.ke');
  const noMsg = await client.post('/api/sms/send', { to: '254712345678' });
  assert.equal(noMsg.status, 400);
  const noTo = await client.post('/api/sms/send', { message: 'hi' });
  assert.equal(noTo.status, 400);
});

test('stk push and sms require admin', async () => {
  const { client: admin, school } = await registerSchool('Role Test School', 'admin@role.ac.ke');
  const boot = await admin.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  await (async () => {
    const hash = await hashPassword('demo12345');
    const { rows } = await db.query('insert into users (school_id, email, password_hash, role, name) values ($1,$2,$3,$4,$5) returning id', [school.id, 'teacher@role.ac.ke', hash, 'teacher', 'T']);
    void rows;
  })();
  const loginRes = await (async () => {
    const c = newClient();
    const r = await c.post('/api/auth/login', { email: 'teacher@role.ac.ke', password: 'demo12345' });
    return { client: c, status: r.status };
  })();
  assert.equal(loginRes.status, 200);
  const push = await loginRes.client.post('/api/mpesa/stkpush', { phone: '254712345678', amount: 100 });
  assert.equal(push.status, 403);
  const sms = await loginRes.client.post('/api/sms/send', { to: '254712345678', message: 'hi' });
  assert.equal(sms.status, 403);
});