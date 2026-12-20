// Start a local Postgres for development, apply the migrations, then stay up.
// This needs no system install: the Postgres binaries come from npm.
import { mkdir } from 'node:fs/promises';
import EmbeddedPostgres from 'embedded-postgres';
import { createPool, migrate } from '../server/db.js';

const dir = process.env.PGDATA_DIR || '.pgdata';
const port = Number(process.env.PGPORT) || 55432;

await mkdir(dir, { recursive: true });
const server = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
});

try {
  await server.initialise();
} catch {
  // Already set up from an earlier run.
}
await server.start();
try {
  await server.createDatabase('somo');
} catch {
  // The database already exists.
}

const url = `postgres://postgres:postgres@127.0.0.1:${port}/somo`;
process.env.DATABASE_URL = url;
const pool = createPool(url);
await migrate(pool);
await pool.end();

console.log(`Local Postgres is ready on ${url}`);
console.log('Now run: npm run server');

async function stop() {
  await server.stop().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
