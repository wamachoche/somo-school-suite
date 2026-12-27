// Year-end promotion of whole classes, with undo.
import { assertArea } from '../access.js';
import { AppError, bad, conflict, notFound } from '../errors.js';
import { tx } from '../db.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { cleanMoves, suggestTarget } from '../promotion.js';
import { text } from '../util.js';

const WRITERS = ['super_admin', 'school_admin', 'admin', 'head_teacher', 'deputy_principal'];

function need(user) {
  assertArea(user, 'learners');
  if (!WRITERS.includes(user.role)) {
    throw new AppError(403, 'area_denied', 'Only a school admin or head teacher can promote classes.');
  }
}

export default async function promotionRoutes(app) {
  const db = app.db;

  // Each class with how many learners are in it now, and where they would go.
  app.get('/api/promotions/plan', async (request) => {
    need(request.user);
    const classes = await db.query(
      `select c.id, c.name, c.curriculum,
              count(l.id) filter (where l.active and l.deleted_at is null)::int as learners
         from classes c
         left join learners l on l.class_id = c.id and l.school_id = c.school_id
        where c.school_id = $1
        group by c.id
        order by c.name`,
      [request.user.schoolId]
    );
    return {
      classes: classes.rows.map((c) => ({
        id: c.id,
        name: c.name,
        curriculum: c.curriculum,
        learners: c.learners,
        suggestedTo: suggestTarget(c.name, classes.rows),
      })),
    };
  });

  app.get('/api/promotions', async (request) => {
    need(request.user);
    const rows = await db.query(
      `select p.id, p.label, p.created_at, p.undone_at, count(m.id)::int as moved
         from promotions p
         left join promotion_moves m on m.promotion_id = p.id
        where p.school_id = $1
        group by p.id
        order by p.created_at desc
        limit 20`,
      [request.user.schoolId]
    );
    return {
      promotions: rows.rows.map((r) => ({
        id: r.id,
        label: r.label,
        createdAt: r.created_at,
        undoneAt: r.undone_at,
        moved: r.moved,
      })),
    };
  });

  app.post('/api/promotions', async (request) => {
    need(request.user);
    const body = request.body || {};
    const label = text(body.label, 80);
    const schoolId = request.user.schoolId;

    const classRows = await db.query('select id from classes where school_id = $1', [schoolId]);
    const moves = cleanMoves(body.moves, new Set(classRows.rows.map((r) => r.id)));

    const result = await tx(db, async (client) => {
      // One promotion at a time per school.
      await client.query('select id from schools where id = $1 for update', [schoolId]);

      // Take the list of learners first, so a chain (7 to 8 and 8 to 9) never moves anyone twice.
      const planned = [];
      for (const m of moves) {
        const found = await client.query(
          `select id, class_id, active from learners
            where school_id = $1 and class_id = $2 and active and deleted_at is null`,
          [schoolId, m.fromClassId]
        );
        for (const l of found.rows) planned.push({ ...m, learnerId: l.id, wasActive: l.active });
      }
      if (!planned.length) bad('There are no learners in the classes you chose.');
      if (planned.length > 5000) bad('Promote at most 5000 learners at once.');

      const made = await client.query(
        'insert into promotions (school_id, label, created_by) values ($1, $2, $3) returning id',
        [schoolId, label, request.user.id]
      );
      const promotionId = made.rows[0].id;

      for (const p of planned) {
        const leaves = p.toClassId === null;
        await client.query(
          `insert into promotion_moves (promotion_id, learner_id, from_class_id, to_class_id, was_active, now_active)
           values ($1, $2, $3, $4, true, $5)`,
          [promotionId, p.learnerId, p.fromClassId, p.toClassId, !leaves]
        );
        if (leaves) {
          await client.query('update learners set active = false where id = $1 and school_id = $2', [
            p.learnerId,
            schoolId,
          ]);
        } else {
          await client.query('update learners set class_id = $1 where id = $2 and school_id = $3', [
            p.toClassId,
            p.learnerId,
            schoolId,
          ]);
        }
      }

      await audit(client, {
        schoolId,
        actorId: request.user.id,
        action: 'promotion.create',
        table: 'promotions',
        rowId: promotionId,
        after: { label, classes: moves.length, learners: planned.length },
        ip: request.ip,
      });
      return { id: promotionId, moved: planned.length };
    });
    return result;
  });

  // Put the learners back, unless someone has already changed them since.
  app.post('/api/promotions/:id/undo', async (request) => {
    need(request.user);
    const schoolId = request.user.schoolId;
    if (!isUuid(request.params.id)) notFound();

    return tx(db, async (client) => {
      await client.query('select id from schools where id = $1 for update', [schoolId]);
      const found = await client.query('select id, undone_at from promotions where id = $1 and school_id = $2', [
        request.params.id,
        schoolId,
      ]);
      if (!found.rowCount) notFound();
      if (found.rows[0].undone_at) conflict('That promotion was already undone.');

      const moves = await client.query(
        `select m.*, l.class_id as cur_class, l.active as cur_active, l.deleted_at
           from promotion_moves m
           join learners l on l.id = m.learner_id and l.school_id = $2
          where m.promotion_id = $1`,
        [request.params.id, schoolId]
      );
      let restored = 0;
      let skipped = 0;
      for (const m of moves.rows) {
        const leaves = m.to_class_id === null;
        const unchanged =
          !m.deleted_at && m.cur_active === m.now_active && (leaves ? m.cur_class === m.from_class_id : m.cur_class === m.to_class_id);
        if (!unchanged) {
          skipped += 1;
          continue;
        }
        await client.query('update learners set class_id = $1, active = $2 where id = $3 and school_id = $4', [
          m.from_class_id,
          m.was_active,
          m.learner_id,
          schoolId,
        ]);
        restored += 1;
      }
      await client.query('update promotions set undone_at = now(), undone_by = $1 where id = $2', [
        request.user.id,
        request.params.id,
      ]);
      await audit(client, {
        schoolId,
        actorId: request.user.id,
        action: 'promotion.undo',
        table: 'promotions',
        rowId: request.params.id,
        after: { restored, skipped },
        ip: request.ip,
      });
      return { restored, skipped };
    });
  });
}
