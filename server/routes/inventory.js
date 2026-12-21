import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { pageWindow, requiredText, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';

export default async function inventoryRoutes(app) {
  const db = app.db;

  app.get('/api/inventory', async (request) => {
    assertArea(request.user, 'inventory');
    const { q } = request.query || {};
    const where = ['i.school_id = $1'];
    const params = [request.user.schoolId];
    if (text(q)) {
      params.push(`%${text(q, 60)}%`);
      where.push(`(i.name ilike $${params.length} or i.category ilike $${params.length})`);
    }
    const total = await db.query(`select count(*)::int as n from inventory_items i where ${where.join(' and ')}`, params);
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await db.query(`select i.* from inventory_items i where ${where.join(' and ')} order by i.name limit ${window.size} offset ${window.offset}`, params);
    return { items: rows.rows.map(itemDto), page: window.page, pages: window.pages, total: total.rows[0].n };
  });

  app.post('/api/inventory', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can add inventory.');
    assertArea(request.user, 'inventory');
    const body = request.body || {};
    const name = requiredText(body.name, 'name', 120);
    const category = text(body.category, 80);
    const quantity = Math.max(0, Number(body.quantity) || 0);
    const unit = text(body.unit, 20) || 'pcs';
    const reorder = Math.max(0, Number(body.reorderLevel) || 0);
    const inserted = await db.query(
      `insert into inventory_items (school_id, name, category, quantity, unit, reorder_level) values ($1,$2,$3,$4,$5,$6) returning *`,
      [request.user.schoolId, name, category, quantity, unit, reorder]
    );
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'inventory.create', table: 'inventory_items', rowId: inserted.rows[0].id, after: { name, quantity }, ip: request.ip });
    return { item: itemDto(inserted.rows[0]) };
  });

  app.patch('/api/inventory/:id', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can change inventory.');
    assertArea(request.user, 'inventory');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from inventory_items where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    const body = request.body || {};
    const changes = {};
    if (body.name !== undefined) changes.name = requiredText(body.name, 'name', 120);
    if (body.category !== undefined) changes.category = text(body.category, 80);
    if (body.unit !== undefined) changes.unit = text(body.unit, 20) || 'pcs';
    if (body.reorderLevel !== undefined) changes.reorder_level = Math.max(0, Number(body.reorderLevel) || 0);
    if (!Object.keys(changes).length) bad('There is nothing to change.');
    const fields = Object.keys(changes);
    const values = fields.map((f) => changes[f]);
    const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const updated = await db.query(`update inventory_items set ${sets} where id = $1 and school_id = $${fields.length + 2} returning *`, [request.params.id, ...values, request.user.schoolId]);
    return { item: itemDto(updated.rows[0]) };
  });

  app.delete('/api/inventory/:id', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can remove inventory.');
    assertArea(request.user, 'inventory');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from inventory_items where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    await db.query('delete from inventory_items where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'inventory.delete', table: 'inventory_items', rowId: request.params.id, before: itemDto(found.rows[0]), ip: request.ip });
    return { ok: true };
  });

  app.post('/api/inventory/:id/move', async (request) => {
    assertArea(request.user, 'inventory');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from inventory_items where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    const body = request.body || {};
    const type = body.type === 'out' ? 'out' : 'in';
    const qty = Math.max(1, Number(body.quantity) || 1);
    if (type === 'out' && found.rows[0].quantity < qty) bad('Not enough stock.');
    const newQty = type === 'out' ? found.rows[0].quantity - qty : found.rows[0].quantity + qty;
    await db.query('update inventory_items set quantity = $1 where id = $2', [newQty, request.params.id]);
    await db.query('insert into inventory_moves (school_id, item_id, quantity, type, note) values ($1,$2,$3,$4,$5)', [request.user.schoolId, request.params.id, qty, type, text(body.note, 200)]);
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'inventory.move', table: 'inventory_items', rowId: request.params.id, after: { type, qty }, ip: request.ip });
    return { ok: true, quantity: newQty };
  });

  app.get('/api/inventory/:id/moves', async (request) => {
    assertArea(request.user, 'inventory');
    if (!isUuid(request.params.id)) notFound();
    const rows = await db.query('select * from inventory_moves where item_id = $1 and school_id = $2 order by created_at desc limit 50', [request.params.id, request.user.schoolId]);
    return { moves: rows.rows.map(moveDto) };
  });
}

function itemDto(row) { return { id: row.id, name: row.name, category: row.category, quantity: row.quantity, unit: row.unit, reorderLevel: row.reorder_level }; }
function moveDto(row) { return { id: row.id, itemId: row.item_id, quantity: row.quantity, type: row.type, note: row.note, createdAt: row.created_at }; }