// Start the API. The database must already exist; this runs the migrations.
import { buildApp } from './app.js';
import { createPool, migrate } from './db.js';

const pool = createPool();
await migrate(pool);

const app = await buildApp({ db: pool, logger: { redact: ['req.headers.cookie', 'req.headers.authorization'] } });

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
