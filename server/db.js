// Database pool, migration runner and a transaction helper.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;

export function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Copy .env.example and fill it in.');
  }
  // A local database needs no TLS. A hosted one must use it.
  const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined;
  return new Pool({ connectionString, ssl, max: 10, idleTimeoutMillis: 30_000 });
}

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

// Applies every .sql file once, in name order, and records it. Uses an advisory
// lock so two servers that start together do not both migrate.
export async function migrate(pool) {
  const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock(721001)');
    await client.query(`
      create table if not exists schema_migrations (
        name text primary key,
        applied_at timestamptz not null default now()
      )
    `);
    for (const file of files) {
      const seen = await client.query('select 1 from schema_migrations where name = $1', [file]);
      if (seen.rowCount) continue;
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into schema_migrations (name) values ($1)', [file]);
        await client.query('commit');
      } catch (error) {
        await client.query('rollback');
        throw new Error(`Migration ${file} failed: ${error.message}`);
      }
    }
  } finally {
    await client.query('select pg_advisory_unlock(721001)').catch(() => {});
    client.release();
  }
}

// Run a function inside one transaction. Any error rolls everything back.
export async function tx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
