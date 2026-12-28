// Extra page access: staff ask for a page, an admin (or the head teacher for
// their staff) grants or removes it. Access is read-only; records can still only
// be added or changed by a school admin.
import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { can, canDecideAccess, canManage, REQUESTABLE_AREAS } from '../../src/lib/rules.js';

const dto = (r) => ({
  id: r.id,
  userId: r.user_id,
  name: r.name || r.email,
  email: r.email,
  role: r.role,
  area: r.area,
  areaLabel: REQUESTABLE_AREAS[r.area] || r.area,
  status: r.status,
  reason: r.reason,
  requestedAt: r.requested_at,
  decidedAt: r.decided_at,
});

export default async function accessRoutes(app) {
  const db = app.db;

  // The pages this person could ask for, with where each request stands.
  app.get('/api/access/mine', async (request) => {
    assertArea(request.user, 'access');
    const rows = await db.query('select area, status from access_grants where user_id = $1', [request.user.id]);
    const state = Object.fromEntries(rows.rows.map((r) => [r.area, r.status]));
    return {
      areas: Object.entries(REQUESTABLE_AREAS)
        .filter(([area]) => !can(request.user.role, area))
        .map(([area, label]) => ({ area, label, status: state[area] || 'none' })),
    };
  });

  app.post('/api/access/request', async (request) => {
    assertArea(request.user, 'access');
    const area = String(request.body?.area || '');
    const reason = String(request.body?.reason || '').trim().slice(0, 300);
    if (!REQUESTABLE_AREAS[area]) bad('That page cannot be requested.');
    if (can(request.user.role, area)) bad('Your role already has that page.');
    const existing = await db.query('select status from access_grants where user_id = $1 and area = $2', [request.user.id, area]);
    if (existing.rows[0]?.status === 'granted') throw new AppError(409, 'conflict', 'You already have that access.');
    await db.query(
      `insert into access_grants (school_id, user_id, area, status, reason)
       values ($1, $2, $3, 'requested', $4)
       on conflict (user_id, area)
       do update set status = 'requested', reason = $4, requested_at = now(), decided_by = null, decided_at = null`,
      [request.user.schoolId, request.user.id, area, reason]
    );
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'access.request', table: 'access_grants', rowId: request.user.id, after: { area, reason }, ip: request.ip });
    return { ok: true };
  });

  // Requests and grants the caller is allowed to decide.
  app.get('/api/access/requests', async (request) => {
    assertArea(request.user, 'access');
    const rows = await db.query(
      `select g.*, u.name, u.email, u.role
         from access_grants g join users u on u.id = g.user_id
        where g.school_id = $1 and u.status = 'active'
        order by (g.status = 'requested') desc, g.requested_at desc
        limit 200`,
      [request.user.schoolId]
    );
    const mine = rows.rows.filter((r) => canDecideAccess(request.user.role, r.role, r.area) && r.user_id !== request.user.id);
    return { requests: mine.map(dto), canDecide: canManage(request.user.role) || mine.length > 0 || ['head_teacher', 'deputy_principal'].includes(request.user.role) };
  });

  // Everyone the caller may give pages to, with what each already has.
  app.get('/api/access/people', async (request) => {
    assertArea(request.user, 'access');
    const [users, grants] = await Promise.all([
      db.query(
        `select id, name, email, role from users
          where school_id = $1 and status = 'active' and id <> $2 and role not in ('parent', 'student')
          order by name nulls last, email limit 300`,
        [request.user.schoolId, request.user.id]
      ),
      db.query('select user_id, area, status from access_grants where school_id = $1', [request.user.schoolId]),
    ]);
    const areas = Object.keys(REQUESTABLE_AREAS);
    const people = [];
    for (const u of users.rows) {
      const options = areas.filter((a) => !can(u.role, a) && canDecideAccess(request.user.role, u.role, a));
      if (!options.length) continue;
      const have = Object.fromEntries(grants.rows.filter((g) => g.user_id === u.id).map((g) => [g.area, g.status]));
      people.push({ id: u.id, name: u.name || u.email, role: u.role, options: options.map((a) => ({ area: a, label: REQUESTABLE_AREAS[a], status: have[a] || 'none' })) });
    }
    return { people };
  });

  // Grant or take away one page for one person (the toggle).
  app.put('/api/access/:userId/:area', async (request) => {
    assertArea(request.user, 'access');
    const { userId, area } = request.params;
    if (!isUuid(userId)) notFound();
    if (!REQUESTABLE_AREAS[area]) bad('That page cannot be granted.');
    const granted = request.body?.granted;
    if (typeof granted !== 'boolean') bad('Say whether to grant or remove it.');
    if (userId === request.user.id) throw new AppError(403, 'area_denied', 'You cannot change your own access.');
    const target = await db.query(`select id, role from users where id = $1 and school_id = $2 and status = 'active'`, [userId, request.user.schoolId]);
    if (!target.rowCount) notFound('That user is not in your school.');
    if (!canDecideAccess(request.user.role, target.rows[0].role, area)) {
      throw new AppError(403, 'area_denied', 'You cannot decide that access.');
    }
    if (can(target.rows[0].role, area)) bad('Their role already has that page.');
    const status = granted ? 'granted' : 'declined';
    await db.query(
      `insert into access_grants (school_id, user_id, area, status, decided_by, decided_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (user_id, area)
       do update set status = $4, decided_by = $5, decided_at = now()`,
      [request.user.schoolId, userId, area, status, request.user.id]
    );
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: `access.${granted ? 'grant' : 'remove'}`, table: 'access_grants', rowId: userId, after: { area, status }, ip: request.ip });
    return { ok: true, status };
  });
}
