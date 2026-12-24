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
process.env.STK_RATE_MAX = '1000';
process.env.SMS_RATE_MAX = '1000';
const CALLBACK_SECRET = 'test-callback-secret-value';
process.env.MPESA_CALLBACK_SECRET = CALLBACK_SECRET;
process.env.MPESA_CALLBACK_URL = `https://example.com/api/mpesa/callback/${CALLBACK_SECRET}`;
process.env.AT_USERNAME = 'sandbox';
process.env.AT_API_KEY = 'test-at-key';

let db;
let app;
let handle;
let checkoutCount = 0;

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
    // Safaricom's own answer when the app asks whether a payment succeeded.
    if (u.includes('/mpesa/stkpushquery')) {
      return { ok: true, status: 200, json: async () => ({ ResultCode: String(globalThis.__mpesaQueryCode ?? '0'), ResultDesc: 'checked' }) };
    }
    if (u.includes('/mpesa/stkpush')) {
      checkoutCount += 1;
      return { ok: true, status: 200, json: async () => ({ CheckoutRequestID: `ws_CO_TEST_${checkoutCount}`, MerchantRequestID: `mr_TEST_${checkoutCount}`, CustomerMessage: 'Success' }) };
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
  assert.match(res.body.checkoutRequestId, /^ws_CO_TEST_\d+$/);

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

const callbackUrl = `/api/mpesa/callback/${CALLBACK_SECRET}`;

const stkBody = (checkoutId, over = {}) => ({
  Body: {
    stkCallback: {
      MerchantRequestID: 'mr_X',
      CheckoutRequestID: checkoutId,
      ResultCode: 0,
      ResultDesc: 'The service request is processed successfully.',
      CallbackMetadata: {
        Item: [
          { Name: 'Amount', Value: 500 },
          { Name: 'MpesaReceiptNumber', Value: `QK${checkoutId.replace(/\W/g, '')}` },
          { Name: 'PhoneNumber', Value: 254712345678 },
        ],
      },
      ...over,
    },
  },
});

async function startPayment(name, email, amount = 500) {
  const { client, school } = await registerSchool(name, email);
  const push = await client.post('/api/mpesa/stkpush', { phone: '0712 345 678', amount });
  assert.equal(push.status, 200, JSON.stringify(push.body));
  return { client, school, checkoutId: push.body.checkoutRequestId };
}

async function firstTransaction(client) {
  const list = await client.get('/api/mpesa/transactions');
  return list.body.transactions[0];
}

test('mpesa callback marks a verified payment as success', async () => {
  globalThis.__mpesaQueryCode = 0;
  const { client, checkoutId } = await startPayment('Cb Test School', 'admin@cb.ac.ke');
  const cb = await client.post(callbackUrl, stkBody(checkoutId));
  assert.equal(cb.status, 200);
  const tx = await firstTransaction(client);
  assert.equal(tx.status, 'success');
  assert.match(tx.mpesaReceipt, /^QKws_CO_TEST_\d+$/);
});

test('mpesa callback with a wrong secret is refused and changes nothing', async () => {
  const { client, checkoutId } = await startPayment('Cb Secret School', 'admin@cbsecret.ac.ke');
  const bad = await client.post('/api/mpesa/callback/not-the-secret', stkBody(checkoutId));
  assert.equal(bad.status, 404);
  const old = await client.post('/api/mpesa/callback', stkBody(checkoutId));
  assert.ok([401, 404].includes(old.status));
  assert.equal((await firstTransaction(client)).status, 'pending');
});

test('mpesa callback with a different amount is not accepted as paid', async () => {
  globalThis.__mpesaQueryCode = 0;
  const { client, checkoutId } = await startPayment('Cb Amount School', 'admin@cbamount.ac.ke', 500);
  const forged = stkBody(checkoutId, {
    CallbackMetadata: { Item: [{ Name: 'Amount', Value: 5 }, { Name: 'MpesaReceiptNumber', Value: 'FORGED1' }] },
  });
  await client.post(callbackUrl, forged);
  const tx = await firstTransaction(client);
  assert.equal(tx.status, 'failed');
  assert.equal(tx.mpesaReceipt, null);
});

test('mpesa callback is not trusted when Safaricom does not confirm it', async () => {
  globalThis.__mpesaQueryCode = 1032;
  const { client, checkoutId } = await startPayment('Cb Query School', 'admin@cbquery.ac.ke');
  await client.post(callbackUrl, stkBody(checkoutId));
  globalThis.__mpesaQueryCode = 0;
  const tx = await firstTransaction(client);
  assert.equal(tx.status, 'failed');
  assert.equal(tx.mpesaReceipt, null);
});

test('a settled mpesa transaction cannot be changed by a second callback', async () => {
  globalThis.__mpesaQueryCode = 0;
  const { client, checkoutId } = await startPayment('Cb Replay School', 'admin@cbreplay.ac.ke');
  await client.post(callbackUrl, stkBody(checkoutId));
  await client.post(callbackUrl, stkBody(checkoutId, { ResultCode: 1, ResultDesc: 'late failure' }));
  const tx = await firstTransaction(client);
  assert.equal(tx.status, 'success');
  assert.match(tx.mpesaReceipt, /^QKws_CO_TEST_\d+$/);
});

test('one receipt number cannot settle two transactions', async () => {
  globalThis.__mpesaQueryCode = 0;
  const one = await startPayment('Cb Dup One', 'admin@cbdup1.ac.ke');
  await one.client.post(callbackUrl, stkBody(one.checkoutId, {
    CallbackMetadata: { Item: [{ Name: 'Amount', Value: 500 }, { Name: 'MpesaReceiptNumber', Value: 'DUPREC1' }] },
  }));
  const two = await startPayment('Cb Dup Two', 'admin@cbdup2.ac.ke');
  await two.client.post(callbackUrl, stkBody(two.checkoutId, {
    CallbackMetadata: { Item: [{ Name: 'Amount', Value: 500 }, { Name: 'MpesaReceiptNumber', Value: 'DUPREC1' }] },
  }));
  assert.equal((await firstTransaction(one.client)).status, 'success');
  assert.equal((await firstTransaction(two.client)).status, 'failed');
});

test('mpesa callback marks cancellation', async () => {
  const { client, checkoutId } = await startPayment('Cb2 Test School', 'admin@cb2.ac.ke');
  await client.post(callbackUrl, {
    Body: { stkCallback: { CheckoutRequestID: checkoutId, ResultCode: 1032, ResultDesc: 'Request cancelled by user.' } },
  });
  assert.equal((await firstTransaction(client)).status, 'cancelled');
});

test('stk push refuses numbers and amounts that cannot be real', async () => {
  const { client } = await registerSchool('Stk Limits School', 'admin@stklimits.ac.ke');
  const foreign = await client.post('/api/mpesa/stkpush', { phone: '+14155550100', amount: 100 });
  assert.equal(foreign.status, 400);
  const fraction = await client.post('/api/mpesa/stkpush', { phone: '0712345678', amount: 10.5 });
  assert.equal(fraction.status, 400);
  const huge = await client.post('/api/mpesa/stkpush', { phone: '0712345678', amount: 150001 });
  assert.equal(huge.status, 400);
});

test('sms send refuses numbers that are not Kenyan mobiles and big batches', async () => {
  const { client } = await registerSchool('Sms Limits School', 'admin@smslimits.ac.ke');
  const foreign = await client.post('/api/sms/send', { to: '+14155550100', message: 'hi' });
  assert.equal(foreign.status, 400);
  const many = Array.from({ length: 51 }, (_, i) => `07123456${String(i).padStart(2, '0')}`);
  const big = await client.post('/api/sms/send', { to: many, message: 'hi' });
  assert.equal(big.status, 400);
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
// ---------- invoice link and learner checks ----------

async function schoolWithInvoice(name, email) {
  const { client } = await registerSchool(name, email);
  const boot = await client.get('/api/bootstrap');
  const g7 = boot.body.classes.find((c) => c.name === 'Grade 7');
  const added = await client.post('/api/learners', { name: 'Amina Achieng', classId: g7.id });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  return { client, learner: added.body.learner, invoice: added.body.invoice };
}

const stkFor = (checkoutId, amount) =>
  stkBody(checkoutId, {
    CallbackMetadata: { Item: [{ Name: 'Amount', Value: amount }, { Name: 'MpesaReceiptNumber', Value: `QKINV${checkoutId.replace(/[^A-Za-z0-9]/g, '').toUpperCase()}` }] },
  });

test('a verified M-Pesa payment is credited to the invoice it was started for', async () => {
  globalThis.__mpesaQueryCode = 0;
  const { client, learner, invoice } = await schoolWithInvoice('Inv Credit School', 'admin@invcredit.ac.ke');
  const push = await client.post('/api/mpesa/stkpush', { phone: '0712345678', amount: 1000, invoiceId: invoice.id });
  assert.equal(push.status, 200, JSON.stringify(push.body));
  await client.post(callbackUrl, stkFor(push.body.checkoutRequestId, 1000));

  const tx = await firstTransaction(client);
  assert.equal(tx.status, 'success');
  assert.equal(tx.credited, true);
  const after = await client.get(`/api/invoices?learnerId=${learner.id}`);
  const mine = (after.body.invoices || []).find((i) => i.id === invoice.id);
  assert.ok(mine, JSON.stringify(after.body));
  assert.equal(mine.paid, 1000);
  assert.equal(mine.payments[0].method, 'M-Pesa');

  // A replayed callback must not credit twice.
  await client.post(callbackUrl, stkFor(push.body.checkoutRequestId, 1000));
  const again = await client.get(`/api/invoices?learnerId=${learner.id}`);
  assert.equal(again.body.invoices.find((i) => i.id === invoice.id).paid, 1000);
});

test('a failed or forged M-Pesa callback does not credit the invoice', async () => {
  globalThis.__mpesaQueryCode = 0;
  const { client, learner, invoice } = await schoolWithInvoice('Inv Forged School', 'admin@invforged.ac.ke');
  const push = await client.post('/api/mpesa/stkpush', { phone: '0712345678', amount: 1000, invoiceId: invoice.id });
  await client.post(callbackUrl, stkFor(push.body.checkoutRequestId, 5));
  const tx = await firstTransaction(client);
  assert.equal(tx.status, 'failed');
  assert.equal(tx.credited, false);
  const after = await client.get(`/api/invoices?learnerId=${learner.id}`);
  assert.equal(after.body.invoices.find((i) => i.id === invoice.id).paid, 0);
});

test('stk push refuses another school invoice and an amount over the balance', async () => {
  const one = await schoolWithInvoice('Inv One School', 'admin@invone.ac.ke');
  const two = await schoolWithInvoice('Inv Two School', 'admin@invtwo.ac.ke');
  const other = await two.client.post('/api/mpesa/stkpush', { phone: '0712345678', amount: 100, invoiceId: one.invoice.id });
  assert.equal(other.status, 404);
  const over = await one.client.post('/api/mpesa/stkpush', { phone: '0712345678', amount: one.invoice.total + 1, invoiceId: one.invoice.id });
  assert.equal(over.status, 400);
  const junk = await one.client.post('/api/mpesa/stkpush', { phone: '0712345678', amount: 100, invoiceId: 'nope' });
  assert.equal(junk.status, 400);
});

test('medical and discipline records only accept a learner of the same school', async () => {
  const one = await schoolWithInvoice('Rec One School', 'admin@recone.ac.ke');
  const two = await schoolWithInvoice('Rec Two School', 'admin@rectwo.ac.ke');
  const foreign = await two.client.post('/api/medical', { learnerId: one.learner.id, condition: 'Asthma' });
  assert.equal(foreign.status, 400);
  const foreignCase = await two.client.post('/api/discipline', { learnerId: one.learner.id, incident: 'Late' });
  assert.equal(foreignCase.status, 400);
  const bad = await two.client.post('/api/medical', { learnerId: 'nope', condition: 'Asthma' });
  assert.equal(bad.status, 400);
  const own = await two.client.post('/api/medical', { learnerId: two.learner.id, condition: 'Asthma' });
  assert.equal(own.status, 200, JSON.stringify(own.body));
});
