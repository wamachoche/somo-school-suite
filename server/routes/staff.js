import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { optionalPhone, pageWindow, requiredText, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';

function hidden() {
  throw new AppError(404, 'not_found', 'That record is not available to you.');
}

export default async function staffRoutes(app) {
  const db = app.db;

  app.get('/api/staff', async (request) => {
    assertArea(request.user, 'staff');
    const { q } = request.query || {};
    const where = ['s.school_id = $1'];
    const params = [request.user.schoolId];
    if (text(q)) {
      params.push(`%${text(q, 60)}%`);
      where.push(`(s.name ilike $${params.length} or s.employee_no ilike $${params.length} or s.department ilike $${params.length})`);
    }
    const whereSql = where.join(' and ');
    const total = await db.query(`select count(*)::int as n from staff s where ${whereSql}`, params);
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await db.query(
      `select s.* from staff s where ${whereSql} order by s.name limit ${window.size} offset ${window.offset}`,
      params
    );
    return { staff: rows.rows.map(staffDto), page: window.page, pages: window.pages, total: total.rows[0].n };
  });

  app.post('/api/staff', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can add staff.');
    assertArea(request.user, 'staff');
    const body = request.body || {};
    const name = requiredText(body.name, 'staff name', 120);
    const employeeNo = requiredText(body.employeeNo, 'employee number', 40);
    const department = text(body.department, 80);
    const position = text(body.position, 80);
    const phone = optionalPhone(body.phone, 'phone');
    const email = text(body.email, 200).toLowerCase();
    const joined = body.joined ? text(body.joined, 20) : null;

    let created;
    try {
      created = await db.query(
        `insert into staff (school_id, employee_no, name, department, position, phone, email, joined)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
        [request.user.schoolId, employeeNo, name, department, position, phone, email, joined]
      );
    } catch (error) {
      if (error.code === '23505') throw new AppError(409, 'conflict', 'That employee number already exists.');
      throw error;
    }

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'staff.create',
      table: 'staff',
      rowId: created.rows[0].id,
      after: { employeeNo, name, department, position },
      ip: request.ip,
    });

    return { staff: staffDto(created.rows[0]) };
  });

  app.patch('/api/staff/:id', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can change staff.');
    assertArea(request.user, 'staff');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from staff where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    const body = request.body || {};
    const changes = {};
    if (body.name !== undefined) changes.name = requiredText(body.name, 'staff name', 120);
    if (body.department !== undefined) changes.department = text(body.department, 80);
    if (body.position !== undefined) changes.position = text(body.position, 80);
    if (body.phone !== undefined) changes.phone = optionalPhone(body.phone, 'phone');
    if (body.email !== undefined) changes.email = text(body.email, 200).toLowerCase();
    if (body.status !== undefined) {
      if (!['active', 'disabled'].includes(body.status)) bad('Choose active or disabled.');
      changes.status = body.status;
    }
    if (!Object.keys(changes).length) bad('There is nothing to change.');

    const fields = Object.keys(changes);
    const values = fields.map((f) => changes[f]);
    const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const updated = await db.query(
      `update staff set ${sets} where id = $1 and school_id = $${fields.length + 2} returning *`,
      [request.params.id, ...values, request.user.schoolId]
    );
    if (!updated.rowCount) notFound();

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'staff.update',
      table: 'staff',
      rowId: request.params.id,
      before: staffDto(found.rows[0]),
      after: changes,
      ip: request.ip,
    });

    return { staff: staffDto(updated.rows[0]) };
  });

  app.delete('/api/staff/:id', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can remove staff.');
    assertArea(request.user, 'staff');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from staff where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    await db.query('delete from staff where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'staff.delete',
      table: 'staff',
      rowId: request.params.id,
      before: staffDto(found.rows[0]),
      ip: request.ip,
    });
    return { ok: true };
  });
}

function staffDto(row) {
  return {
    id: row.id,
    schoolId: row.school_id,
    employeeNo: row.employee_no,
    name: row.name,
    department: row.department,
    position: row.position,
    phone: row.phone,
    email: row.email,
    joined: row.joined,
    status: row.status,
  };
}