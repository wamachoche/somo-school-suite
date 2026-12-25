import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../server/app.js';
import { startTestDatabase } from './helpers/testdb.js';
import { makeClientFactory } from './helpers/harness.js';
import { hashToken } from '../server/auth.js';

process.env.NODE_ENV = 'test';
process.env.LOGIN_RATE_MAX = '500';

let app;
let handle;
const newClient = makeClientFactory(() => app);
const realFetch = globalThis.fetch;

before(async () => {
  handle = await startTestDatabase();
  app = await buildApp({ db: handle.pool });
  // No real email leaves the test: the mail provider is answered locally.
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: async () => ({ id: 'test-email-id' }),
    text: async () => JSON.stringify({ id: 'test-email-id' }),
  });
});
after(async () => {
  globalThis.fetch = realFetch;
  delete process.env.RESEND_API_KEY;
  await app?.close();
  await handle?.stop();
});

async function putToken(email, raw, interval = '1 hour') {
  const { rows } = await handle.pool.query('select id from users where lower(email) = lower($1)', [email]);
  await handle.pool.query(
    `insert into auth_tokens (user_id, purpose, token_hash, expires_at)
     values ($1, 'email_verify', $2, now() + $3::interval)`,
    [rows[0].id, hashToken(raw), interval]
  );
}

test('without email set up, registering signs you in as before', async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.Agent_Setup;
  const client = newClient();
  const res = await client.post('/api/auth/register', { schoolName: 'Plain School', county: 'Nairobi', email: 'admin@plain.ac.ke', password: 'demo12345' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.user);
  assert.equal(res.body.needsVerification, undefined);
  assert.equal((await client.get('/api/auth/me')).status, 200);
});

test('with email set up, a new admin must confirm the address before signing in', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  const client = newClient();
  const res = await client.post('/api/auth/register', { schoolName: 'Verify School', county: 'Nairobi', email: 'admin@verify.ac.ke', password: 'demo12345' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.needsVerification, true);
  assert.equal(res.body.user, undefined);
  assert.equal((await client.get('/api/auth/me')).status, 401);

  // The right password is refused with a clear reason; a wrong one is not told apart.
  const login = newClient();
  const blocked = await login.post('/api/auth/login', { email: 'admin@verify.ac.ke', password: 'demo12345' });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'unverified');
  const wrong = await newClient().post('/api/auth/login', { email: 'admin@verify.ac.ke', password: 'not-the-password' });
  assert.equal(wrong.status, 401);

  // Opening the emailed link confirms the address, once.
  const raw = 'a'.repeat(64);
  await putToken('admin@verify.ac.ke', raw);
  const verify = newClient();
  assert.equal((await verify.post('/api/auth/verify-email', { token: raw })).status, 200);
  assert.equal((await newClient().post('/api/auth/verify-email', { token: raw })).status, 400);
  const ok = await newClient().post('/api/auth/login', { email: 'admin@verify.ac.ke', password: 'demo12345' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
});

test('a bad, missing or expired link is refused', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  await newClient().post('/api/auth/register', { schoolName: 'Expiry School', county: 'Nairobi', email: 'admin@expiry.ac.ke', password: 'demo12345' });
  const client = newClient();
  assert.equal((await client.post('/api/auth/verify-email', {})).status, 400);
  assert.equal((await client.post('/api/auth/verify-email', { token: 'b'.repeat(64) })).status, 400);
  await putToken('admin@expiry.ac.ke', 'c'.repeat(64), '-1 hour');
  assert.equal((await client.post('/api/auth/verify-email', { token: 'c'.repeat(64) })).status, 400);
  const still = await newClient().post('/api/auth/login', { email: 'admin@expiry.ac.ke', password: 'demo12345' });
  assert.equal(still.status, 403);
});

test('asking for a new link gives the same answer for every address', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  await newClient().post('/api/auth/register', { schoolName: 'Resend School', county: 'Nairobi', email: 'admin@resend.ac.ke', password: 'demo12345' });
  const known = await newClient().post('/api/auth/resend-verification', { email: 'admin@resend.ac.ke' });
  const unknown = await newClient().post('/api/auth/resend-verification', { email: 'nobody@nowhere.ac.ke' });
  assert.equal(known.status, 200);
  assert.deepEqual(known.body, unknown.body);
  const { rows } = await handle.pool.query(
    "select count(*)::int as n from auth_tokens t join users u on u.id = t.user_id where lower(u.email) = 'admin@resend.ac.ke' and t.purpose = 'email_verify' and t.used_at is null"
  );
  assert.equal(rows[0].n, 1);
});

test('resetting the password through the emailed link also confirms the address', async () => {
  process.env.RESEND_API_KEY = 're_test_key';
  await newClient().post('/api/auth/register', { schoolName: 'Reset Verify School', county: 'Nairobi', email: 'admin@resetver.ac.ke', password: 'demo12345' });
  const { rows } = await handle.pool.query("select id from users where email = 'admin@resetver.ac.ke'");
  const raw = 'd'.repeat(64);
  await handle.pool.query(
    "insert into auth_tokens (user_id, purpose, token_hash, expires_at) values ($1, 'password_reset', $2, now() + interval '1 hour')",
    [rows[0].id, hashToken(raw)]
  );
  assert.equal((await newClient().post('/api/auth/reset-password', { token: raw, password: 'newpass1234' })).status, 200);
  assert.equal((await newClient().post('/api/auth/login', { email: 'admin@resetver.ac.ke', password: 'newpass1234' })).status, 200);
});

test('accounts that existed before verification stay able to sign in', async () => {
  const { rows } = await handle.pool.query(
    `select count(*)::int as n from users where email_verified_at is null and email not in
       ('admin@expiry.ac.ke','admin@resend.ac.ke')`
  );
  assert.equal(rows[0].n, 0);
});
