// The API. Build it without listening, so the tests can call it in process.
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { AccessError } from './access.js';
import { AppError } from './errors.js';
import { loadLinks, requireCsrf, sessionCookieName, userFromToken } from './auth.js';
import { publicRoutes, sessionRoutes } from './routes/auth.js';
import learnerRoutes from './routes/learners.js';
import markRoutes from './routes/marks.js';
import feeRoutes from './routes/fees.js';
import schoolRoutes from './routes/school.js';
import subjectRoutes from './routes/subjects.js';

const allowedOrigins = () =>
  (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

// A write must come from the school's own site. Some tools send no Origin
// header, so the CSRF token is still the main check.
function checkOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return;
  const allowed = allowedOrigins();
  if (allowed.length) {
    if (!allowed.includes(origin)) {
      throw new AppError(403, 'origin', 'That request came from another site.');
    }
    return;
  }
  try {
    if (new URL(origin).host === request.headers.host) return;
  } catch {
    /* fall through */
  }
  throw new AppError(403, 'origin', 'That request came from another site.');
}

export async function buildApp({ db, logger = false } = {}) {
  if (!db) throw new Error('buildApp needs a database pool.');

  const app = Fastify({ logger, trustProxy: true, bodyLimit: 64 * 1024 });
  app.decorate('db', db);

  await app.register(cookie);
  if (allowedOrigins().length) {
    await app.register(cors, {
      origin: allowedOrigins(),
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['content-type', 'x-csrf-token'],
    });
  }
  await app.register(rateLimit, { global: false, max: 300, timeWindow: '1 minute' });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('cache-control', 'no-store');
    if (process.env.NODE_ENV === 'production') {
      reply.header('strict-transport-security', 'max-age=63072000; includeSubDomains');
    }
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError || error instanceof AccessError) {
      return reply
        .code(error.status)
        .send({ error: { code: error.code, message: error.message } });
    }
    if (error.code === '23505') {
      return reply
        .code(409)
        .send({ error: { code: 'conflict', message: 'That record already exists.' } });
    }
    if (error.statusCode && error.statusCode < 500) {
      const message =
        error.statusCode === 429
          ? 'Too many requests. Wait a moment, then try again.'
          : 'That request was not valid.';
      return reply
        .code(error.statusCode)
        .send({ error: { code: 'bad_request', message } });
    }
    request.log.error(error);
    return reply
      .code(500)
      .send({ error: { code: 'server_error', message: 'The server had a problem. Try again.' } });
  });

  app.get('/api/health', async () => ({ ok: true, time: new Date().toISOString() }));

  // Sign-in is the only public part. It sets the session cookie.
  await app.register(async (api) => {
    await publicRoutes(api);
  });

  // Everything else needs a session. Writes also need the CSRF token.
  await app.register(async (api) => {
    api.addHook('preHandler', async (request) => {
      const token = request.cookies[sessionCookieName()];
      const user = await userFromToken(db, token);
      if (!user) throw new AppError(401, 'not_signed_in', 'Sign in to continue.');
      request.user = user;
      request.links = await loadLinks(db, user);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
        requireCsrf(request);
        checkOrigin(request);
      }
    });

    await sessionRoutes(api);
    await learnerRoutes(api);
    await markRoutes(api);
    await feeRoutes(api);
    await schoolRoutes(api);
    await subjectRoutes(api);
  });

  return app;
}
