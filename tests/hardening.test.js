// Environment checks and the secret scan.
// Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEnv } from '../server/env.js';
import { scanRepository, scanText, trackedDangerous } from '../scripts/scan-secrets.mjs';

const base = () => ({
  DATABASE_URL: 'postgres://somo:somo@127.0.0.1:55432/somo',
  NODE_ENV: 'development',
});

test('the API stops without DATABASE_URL', () => {
  assert.throws(() => checkEnv({}), /DATABASE_URL/);
});

test('unused credentials are removed from the process', () => {
  const env = { ...base(), GITHUB_TOKEN: 'ghp_example', NEON_API_KEY: 'napi_example', PATH: '/bin' };
  const result = checkEnv(env);
  assert.deepEqual(result.dropped.sort(), ['GITHUB_TOKEN', 'NEON_API_KEY']);
  assert.equal(env.GITHUB_TOKEN, undefined);
  assert.equal(env.NEON_API_KEY, undefined);
  assert.equal(env.DATABASE_URL, base().DATABASE_URL);
  assert.equal(env.PATH, '/bin');
});

test('production needs an https origin', () => {
  assert.throws(() => checkEnv({ ...base(), NODE_ENV: 'production', DATABASE_SSL: 'true' }), /ALLOWED_ORIGIN/);
  assert.throws(
    () =>
      checkEnv({
        ...base(),
        NODE_ENV: 'production',
        DATABASE_SSL: 'true',
        ALLOWED_ORIGIN: 'http://somo.example',
      }),
    /https/
  );
  assert.throws(
    () =>
      checkEnv({
        ...base(),
        NODE_ENV: 'production',
        DATABASE_SSL: 'true',
        ALLOWED_ORIGIN: 'https://somo.example/app',
      }),
    /origin only/
  );
  const ok = checkEnv({
    ...base(),
    NODE_ENV: 'production',
    DATABASE_SSL: 'true',
    ALLOWED_ORIGIN: 'https://somo.example',
  });
  assert.deepEqual(ok.warnings, []);
});

test('a production database without TLS gives a warning', () => {
  const result = checkEnv({
    ...base(),
    NODE_ENV: 'production',
    DATABASE_SSL: 'false',
    ALLOWED_ORIGIN: 'https://somo.example',
  });
  assert.match(result.warnings.join(' '), /DATABASE_SSL/);
});

test('the scanner finds real-looking credentials in text', () => {
  // Written in parts so this test file is not a finding itself.
  const sample = [
    'const key = "' + 'AKIA' + 'IOSFODNN7EXAMPLE";',
    'token ' + 'ghp_' + 'abcdefghijklmnopqrstuvwxyz0123456789',
    'DB=postgres://school:' + 'SuperSecret99' + '@db.example.com:5432/somo',
    '-----BEGIN RSA ' + 'PRIVATE KEY-----',
  ].join('\n');
  const findings = scanText('sample.js', sample);
  assert.equal(findings.length, 4);
});

test('the scanner ignores placeholders and local addresses', () => {
  const sample = [
    'postgres://postgres:postgres@127.0.0.1:55432/somo',
    'postgres://user:password@localhost/somo',
    'postgres://USER:PASSWORD@HOST/DB',
  ].join('\n');
  assert.deepEqual(scanText('sample.env', sample), []);
});

test('the repository has no tracked secret and no tracked env file', () => {
  assert.deepEqual(scanRepository(), []);
  assert.deepEqual(trackedDangerous(), []);
});
