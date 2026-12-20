// Apply the migrations, then stop. Use this before a deploy.
import { createPool, migrate } from './db.js';

const pool = createPool();
try {
  await migrate(pool);
  console.log('Migrations are up to date.');
} finally {
  await pool.end();
}
