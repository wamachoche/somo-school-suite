import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { tx } from '../db.js';
import { audit } from '../audit.js';
import { currentTerm, isUuid } from '../rows.js';
import { cleanFeeItems, defaultItems, rebuildUnpaidInvoice } from '../fees.js';

const READERS = ['super_admin', 'school_admin', 'admin', 'accountant'];
const WRITERS = ['super_admin', 'school_admin', 'admin'];

function need(user, list, message) {
  assertArea(user, 'fees');
  if (!list.includes(user.role)) throw new AppError(403, 'area_denied', message);
}

export default async function feeStructureRoutes(app) {
  const db = app.db;

  async function loadClass(schoolId, id) {
    if (!isUuid(id)) notFound();
    const { rows } = await db.query('select id, name, curriculum from classes where id = $1 and school_id = $2', [
      id,
      schoolId,
    ]);
    if (!rows.length) notFound();
    return rows[0];
  }

  app.get('/api/fee-structures', async (request) => {
    need(request.user, READERS, 'Only a school admin or accountant can see fee structures.');
    const classes = await db.query('select id, name, curriculum from classes where school_id = $1 order by name', [
      request.user.schoolId,
    ]);
    const saved = await db.query('select class_id, items from fee_structures where school_id = $1', [
      request.user.schoolId,
    ]);
    const byClass = new Map();
    for (const r of saved.rows) {
      try {
        byClass.set(r.class_id, cleanFeeItems(r.items));
      } catch {
        // A damaged template is shown as the default.
      }
    }
    return {
      classes: classes.rows.map((c) => ({
        id: c.id,
        name: c.name,
        curriculum: c.curriculum,
        custom: byClass.has(c.id),
        items: byClass.get(c.id) || defaultItems(c.curriculum),
      })),
    };
  });

  app.put('/api/fee-structures/:classId', async (request) => {
    need(request.user, WRITERS, 'Only a school admin can change fee structures.');
    const cls = await loadClass(request.user.schoolId, request.params.classId);
    const items = cleanFeeItems(request.body?.items);
    await db.query(
      `insert into fee_structures (school_id, class_id, items, updated_by)
       values ($1, $2, $3, $4)
       on conflict (school_id, class_id)
       do update set items = excluded.items, updated_by = excluded.updated_by, updated_at = now()`,
      [request.user.schoolId, cls.id, JSON.stringify(items), request.user.id]
    );
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'fees.structure.save',
      table: 'fee_structures',
      rowId: cls.id,
      after: { items },
      ip: request.ip,
    });
    return { ok: true, items };
  });

  app.delete('/api/fee-structures/:classId', async (request) => {
    need(request.user, WRITERS, 'Only a school admin can change fee structures.');
    const cls = await loadClass(request.user.schoolId, request.params.classId);
    await db.query('delete from fee_structures where school_id = $1 and class_id = $2', [
      request.user.schoolId,
      cls.id,
    ]);
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'fees.structure.reset',
      table: 'fee_structures',
      rowId: cls.id,
      ip: request.ip,
    });
    return { ok: true };
  });

  // ---- bursaries: a percentage off a learner's fees ----

  app.get('/api/bursaries', async (request) => {
    need(request.user, READERS, 'Only a school admin or accountant can see bursaries.');
    const rows = await db.query(
      `select b.learner_id, b.percent, b.note, l.name, l.adm
         from bursaries b join learners l on l.id = b.learner_id
        where b.school_id = $1 and l.deleted_at is null
        order by l.name`,
      [request.user.schoolId]
    );
    return {
      bursaries: rows.rows.map((r) => ({
        learnerId: r.learner_id,
        name: r.name,
        adm: r.adm,
        percent: r.percent,
        note: r.note,
      })),
    };
  });

  async function learnerClass(client, schoolId, learnerId) {
    if (!isUuid(learnerId)) notFound();
    const { rows } = await client.query(
      `select l.id, c.id as class_id, c.curriculum
         from learners l join classes c on c.id = l.class_id
        where l.id = $1 and l.school_id = $2 and l.deleted_at is null`,
      [learnerId, schoolId]
    );
    if (!rows.length) notFound();
    return rows[0];
  }

  async function refreshInvoice(client, request, learner) {
    const term = await currentTerm(client, request.user.schoolId);
    return rebuildUnpaidInvoice(client, {
      schoolId: request.user.schoolId,
      learnerId: learner.id,
      termId: term.id,
      cls: { id: learner.class_id, curriculum: learner.curriculum },
    });
  }

  app.put('/api/bursaries/:learnerId', async (request) => {
    need(request.user, WRITERS, 'Only a school admin can grant a bursary.');
    const percent = request.body?.percent;
    if (typeof percent !== 'number' || !Number.isInteger(percent) || percent < 1 || percent > 100) {
      bad('The bursary must be a whole percentage from 1 to 100.');
    }
    const note = String(request.body?.note ?? '').trim().slice(0, 200);
    const result = await tx(db, async (client) => {
      const learner = await learnerClass(client, request.user.schoolId, request.params.learnerId);
      await client.query(
        `insert into bursaries (school_id, learner_id, percent, note, created_by)
         values ($1, $2, $3, $4, $5)
         on conflict (learner_id)
         do update set percent = excluded.percent, note = excluded.note, created_by = excluded.created_by`,
        [request.user.schoolId, learner.id, percent, note, request.user.id]
      );
      const invoiceUpdated = await refreshInvoice(client, request, learner);
      await audit(client, {
        schoolId: request.user.schoolId,
        actorId: request.user.id,
        action: 'bursary.save',
        table: 'bursaries',
        rowId: learner.id,
        after: { percent, invoiceUpdated },
        ip: request.ip,
      });
      return { ok: true, invoiceUpdated };
    });
    return result;
  });

  app.delete('/api/bursaries/:learnerId', async (request) => {
    need(request.user, WRITERS, 'Only a school admin can remove a bursary.');
    return tx(db, async (client) => {
      const learner = await learnerClass(client, request.user.schoolId, request.params.learnerId);
      await client.query('delete from bursaries where school_id = $1 and learner_id = $2', [
        request.user.schoolId,
        learner.id,
      ]);
      const invoiceUpdated = await refreshInvoice(client, request, learner);
      await audit(client, {
        schoolId: request.user.schoolId,
        actorId: request.user.id,
        action: 'bursary.remove',
        table: 'bursaries',
        rowId: learner.id,
        after: { invoiceUpdated },
        ip: request.ip,
      });
      return { ok: true, invoiceUpdated };
    });
  });
}
