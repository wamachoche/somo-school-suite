// The API. Build it without listening, so the tests can call it in process.
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { AccessError } from './access.js';
import { AppError } from './errors.js';
import { loadLinks, requireCsrf, sessionCookieName, userFromToken } from './auth.js';
import { allowedOrigins, checkOrigin, requireJson } from './origin.js';
import { publicRoutes, sessionRoutes } from './routes/auth.js';
import learnerRoutes from './routes/learners.js';
import markRoutes from './routes/marks.js';
import feeRoutes from './routes/fees.js';
import schoolRoutes from './routes/school.js';
import subjectRoutes from './routes/subjects.js';
import staffRoutes from './routes/staff.js';
import libraryRoutes from './routes/library.js';
import inventoryRoutes from './routes/inventory.js';
import modulesRoutes from './routes/modules.js';
import schoolsRoutes from './routes/schools.js';
import paymentsRoutes from './routes/payments.js';
import mpesaCallbackRoutes from './routes/mpesaCallback.js';
import smsRoutes from './routes/sms.js';
import attendanceRoutes from './routes/attendance.js';
import userRoutes from './routes/users.js';
import emailRoutes from './routes/email.js';
import aiRoutes from './routes/ai.js';
import storageRoutes from './routes/storage.js';
import timetableRoutes from './routes/timetable.js';
import gradingRoutes from './routes/grading.js';
import feeStructureRoutes from './routes/feeStructures.js';
import promotionRoutes from './routes/promotions.js';
import examRoutes from './routes/exams.js';
import teachingRoutes from './routes/teaching.js';
import accessRoutes from './routes/access.js';
import announceSendRoutes from './routes/announceSend.js';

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
  // Every route is limited per IP. The tests call many routes from one address,
  // so the global limit is off there and the route limits still apply.
  await app.register(rateLimit, {
    global: process.env.NODE_ENV !== 'test',
    max: Number(process.env.RATE_LIMIT_MAX) || 300,
    timeWindow: '1 minute',
    allowList: (request) => request.url === '/api/health',
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'no-referrer');
    reply.header(
      'permissions-policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()'
    );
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

  // Safaricom calls this with no session. It is guarded by a secret in the URL.
  await app.register(async (api) => {
    await mpesaCallbackRoutes(api);
  });

  // Everything else needs a session. Writes also need the CSRF token.
  await app.register(async (api) => {
    api.addHook('preHandler', async (request) => {
      const token = request.cookies[sessionCookieName()];
      const user = await userFromToken(db, token);
      if (!user) throw new AppError(401, 'not_signed_in', 'Sign in to continue.');
      request.user = user;
      request.links = await loadLinks(db, user);
      const granted = await db.query(
        "select area from access_grants where user_id = $1 and status = 'granted'",
        [user.id]
      );
      user.extraAreas = granted.rows.map((g) => g.area);
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
        requireCsrf(request);
        requireJson(request);
        checkOrigin(request);
      }
    });

    await sessionRoutes(api);
    await learnerRoutes(api);
    await markRoutes(api);
    await feeRoutes(api);
    await schoolRoutes(api);
    await subjectRoutes(api);
    await staffRoutes(api);
    await attendanceRoutes(api);
    await libraryRoutes(api);
    await inventoryRoutes(api);
    await modulesRoutes(api);
    await schoolsRoutes(api);
    await paymentsRoutes(api);
    await smsRoutes(api);
    await userRoutes(api);
    await emailRoutes(api);
    await aiRoutes(api);
    await storageRoutes(api);
    await timetableRoutes(api);
    await gradingRoutes(api);
    await feeStructureRoutes(api);
    await promotionRoutes(api);
    await examRoutes(api);
    await teachingRoutes(api);
    await accessRoutes(api);
    await announceSendRoutes(api);
  });

  return app;
}
