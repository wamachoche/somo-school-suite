// Start the API. The database must already exist; this runs the migrations.
import { buildApp } from './app.js';
import { createPool, migrate } from './db.js';
import { checkEnv } from './env.js';

const { warnings, dropped } = checkEnv();
if (dropped.length) {
  console.warn(`Unused credential variables were removed from the process: ${dropped.join(', ')}`);
}
for (const warning of warnings) console.warn(warning);

const production = process.env.NODE_ENV === 'production';
const pool = createPool();
await migrate(pool);

const app = await buildApp({
  db: pool,
  logger: {
    level: process.env.LOG_LEVEL || (production ? 'info' : 'debug'),
    redact: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["x-csrf-token"]',
      'res.headers["set-cookie"]',
    ],
  },
});

const port = Number(process.env.PORT) || 8080;
await app.listen({ port, host: '0.0.0.0' });
app.log.info(`Somo API on port ${port}`);

async function shutdown() {
  await app.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
