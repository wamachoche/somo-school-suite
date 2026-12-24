import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { optionalDate, pageWindow, requiredText, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';

function crud(app, base, table, createFields, dto) {
  // base: '/api/transport' etc. table name. createFields: (body) => object of columns.
  app.get(base, async (request) => {
    assertArea(request.user, areaFor(base));
    const total = await app.db.query(`select count(*)::int as n from ${table} where school_id = $1`, [request.user.schoolId]);
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await app.db.query(`select * from ${table} where school_id = $1 order by created_at desc limit ${window.size} offset ${window.offset}`, [request.user.schoolId]);
    return { items: rows.rows.map(dto), page: window.page, pages: window.pages, total: total.rows[0].n };
  });
  app.post(base, async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can add records.');
    assertArea(request.user, areaFor(base));
    const body = request.body || {};
    const cols = createFields(body);
    if (!cols) bad('Missing required fields.');
    // A record may only point at a learner of this school.
    if (body.learnerId) {
      if (!isUuid(body.learnerId)) bad('Choose a valid learner.');
      const learner = await app.db.query(
        'select 1 from learners where id = $1 and school_id = $2 and deleted_at is null',
        [body.learnerId, request.user.schoolId]
      );
      if (!learner.rowCount) bad('That learner was not found in your school.');
    }
    const keys = Object.keys(cols);
    const vals = keys.map((k) => cols[k]);
    const placeholders = keys.map((_, i) => `$${i + 2}`).join(', ');
    const inserted = await app.db.query(
      `insert into ${table} (school_id, ${keys.join(', ')}) values ($1, ${placeholders}) returning *`,
      [request.user.schoolId, ...vals]
    );
    await audit(app.db, { schoolId: request.user.schoolId, actorId: request.user.id, action: `${table}.create`, table, rowId: inserted.rows[0].id, ip: request.ip });
    return { item: dto(inserted.rows[0]) };
  });
  app.delete(`${base}/:id`, async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can remove records.');
    assertArea(request.user, areaFor(base));
    if (!isUuid(request.params.id)) notFound();
    const found = await app.db.query(`select * from ${table} where id = $1 and school_id = $2`, [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    await app.db.query(`delete from ${table} where id = $1 and school_id = $2`, [request.params.id, request.user.schoolId]);
    await audit(app.db, { schoolId: request.user.schoolId, actorId: request.user.id, action: `${table}.delete`, table, rowId: request.params.id, before: dto(found.rows[0]), ip: request.ip });
    return { ok: true };
  });
}

function areaFor(base) {
  if (base.includes('transport')) return 'transport';
  if (base.includes('boarding')) return 'boarding';
  if (base.includes('meals')) return 'meals';
  if (base.includes('medical')) return 'medical';
  if (base.includes('discipline')) return 'discipline';
  return 'overview';
}

export default async function modulesRoutes(app) {
  // transport
  crud(app, '/api/transport', 'transport_routes', (b) => {
    const name = requiredText(b.name, 'route name', 120);
    return { name, vehicle: text(b.vehicle, 80), driver: text(b.driver, 120), capacity: Math.max(0, Number(b.capacity) || 0) };
  }, (r) => ({ id: r.id, name: r.name, vehicle: r.vehicle, driver: r.driver, capacity: r.capacity }));

  // boarding
  crud(app, '/api/boarding', 'boarding_houses', (b) => {
    const name = requiredText(b.name, 'house name', 120);
    return { name, capacity: Math.max(0, Number(b.capacity) || 0), warden: text(b.warden, 120) };
  }, (r) => ({ id: r.id, name: r.name, capacity: r.capacity, warden: r.warden }));

  // meals
  crud(app, '/api/meals', 'meals', (b) => {
    const name = requiredText(b.name, 'meal name', 120);
    return { name, meal_type: text(b.mealType, 40) || 'lunch', served_on: optionalDate(b.servedOn, 'date') || new Date().toISOString().slice(0, 10), notes: text(b.notes, 200) };
  }, (r) => ({ id: r.id, name: r.name, mealType: r.meal_type, servedOn: r.served_on, notes: r.notes }));

  // medical
  crud(app, '/api/medical', 'medical_records', (b) => {
    return { learner_id: b.learnerId && isUuid(b.learnerId) ? b.learnerId : null, condition: text(b.condition, 200), medication: text(b.medication, 200), notes: text(b.notes, 500), recorded_on: optionalDate(b.recordedOn, 'date') || new Date().toISOString().slice(0, 10) };
  }, (r) => ({ id: r.id, learnerId: r.learner_id, condition: r.condition, medication: r.medication, notes: r.notes, recordedOn: r.recorded_on }));

  // discipline
  crud(app, '/api/discipline', 'discipline_cases', (b) => {
    const incident = requiredText(b.incident, 'incident', 500);
    return { learner_id: b.learnerId && isUuid(b.learnerId) ? b.learnerId : null, incident, action_taken: text(b.actionTaken, 500), recorded_on: optionalDate(b.recordedOn, 'date') || new Date().toISOString().slice(0, 10) };
  }, (r) => ({ id: r.id, learnerId: r.learner_id, incident: r.incident, actionTaken: r.action_taken, recordedOn: r.recorded_on }));
}