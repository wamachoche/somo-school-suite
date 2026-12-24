// A throwaway Postgres for the API tests, using the npm Postgres binaries.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { createPool, migrate } from '../../server/db.js';

export async function startTestDatabase() {
  const dir = await mkdtemp(path.join(tmpdir(), 'somo-pg-'));
  const port = 20000 + ((process.pid * 7 + Math.floor(Math.random() * 20000)) % 30000);
  const server = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    logger: () => {},
  });

  await server.initialise();
  await server.start();
  await server.createDatabase('somo_test');

  const url = `postgres://postgres:postgres@127.0.0.1:${port}/somo_test`;
  process.env.DATABASE_URL = url;
  const pool = createPool(url);
  // A connection cut during shutdown must not crash the test run.
  pool.on('error', () => {});
  await migrate(pool);

  return {
    pool,
    url,
    async stop() {
      await pool.end().catch(() => {});
      await server.stop().catch(() => {});
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    },
  };
}
