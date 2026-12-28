import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSpec } from '../scripts/openapi.mjs';

test('docs/openapi.json matches the routes (run npm run docs:api to refresh)', () => {
  const saved = JSON.parse(readFileSync(new URL('../docs/openapi.json', import.meta.url), 'utf8'));
  assert.deepEqual(saved, buildSpec());
});

test('the spec lists sign-in and the new teaching routes', () => {
  const spec = buildSpec();
  assert.ok(spec.paths['/api/auth/login'].post);
  assert.ok(spec.paths['/api/teaching/{userId}'].put);
  assert.ok(spec.paths['/api/transport/{id}'].delete);
});
