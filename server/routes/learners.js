// Learners. Add and delete are admin only. A teacher may read the learners in
// the classes they teach.
import { assertArea, assertLearnerCreate, assertLearnerRead, assertLearnerWrite } from '../access.js';
import { nextAdmissionNumber } from '../../src/lib/rules.js';
import { bad, conflict, notFound } from '../errors.js';
import { tx } from '../db.js';
import { audit } from '../audit.js';
import { learnerDto } from '../dto.js';
import { currentTerm, isUuid, loadLearner } from '../rows.js';
import { optionalPhone, optionalYear, pageWindow, requiredText, text } from '../util.js';

const GENDERS = ['F', 'M'];

async function loadClass(db, schoolId, id) {
  if (!isUuid(id)) notFound();
  const { rows } = await db.query(
    'select id, name, curriculum from classes where id = $1 and school_id = $2',
    [id, schoolId]
  );
  if (!rows.length) notFound();
  return rows[0];
}

function schoolYear() {
  return new Date().getFullYear();
}

export default async function learnerRoutes(app) {
  const db = app.db;

  app.get('/api/learners', async (request) => {
    assertArea(request.user, 'learners');
    const { classId, q } = request.query || {};

    const where = ['l.school_id = $1', 'l.deleted_at is null'];
    const params = [request.user.schoolId];

    if (request.user.role === 'teacher') {
      params.push(request.links.classIds);
      if (!request.links.classIds.length) return { learners: [], page: 1, pages: 1, total: 0 };
      where.push(`l.class_id = any($${params.length}::uuid[])`);
    }
    if (classId) {
      params.push(classId);
      where.push(`l.class_id = $${params.length}`);
    }
    if (text(q)) {
      params.push(`%${text(q, 60)}%`);
      where.push(`(l.name ilike $${params.length} or l.adm ilike $${params.length})`);
    }

    const whereSql = where.join(' and ');
    const total = await db.query(`select count(*)::int as n from learners l where ${whereSql}`, params);
    // The page must fit the real total, or a stale page number finds no rows.
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await db.query(
      `select l.*, c.name as class_name
         from learners l join classes c on c.id = l.class_id
        where ${whereSql}
        order by l.adm
        limit ${window.size} offset ${window.offset}`,
      params
    );

    return {
      learners: rows.rows.map(learnerDto),
      page: window.page,
      pages: window.pages,
      total: total.rows[0].n,
    };
  });

  app.get('/api/learners/:id', async (request) => {
    const learner = await loadLearner(db, request.user.schoolId, request.params.id);
    assertLearnerRead(request.user, learner, request.links);
    const invoice = await db.query(
      `select i.id, i.total, i.term_id, coalesce(sum(p.amount), 0)::int as paid
         from invoices i
         left join payments p on p.invoice_id = i.id
        where i.learner_id = $1 and i.school_id = $2
        group by i.id
        order by i.created_at desc
        limit 1`,
      [learner.id, request.user.schoolId]
    );
    return {
      learner,
      invoice: invoice.rows.length
        ? {
            id: invoice.rows[0].id,
            total: invoice.rows[0].total,
            paid: invoice.rows[0].paid,
            balance: Math.max(0, invoice.rows[0].total - invoice.rows[0].paid),
            termId: invoice.rows[0].term_id,
          }
        : null,
    };
  });

  app.post('/api/learners', async (request) => {
    assertLearnerCreate(request.user, request.user.schoolId);
    const body = request.body || {};
    const name = requiredText(body.name, 'learner name', 120);
    const gender = GENDERS.includes(body.gender) ? body.gender : 'F';
    const guardian = text(body.guardian, 120);
    const phone = optionalPhone(body.phone, 'guardian phone');
    const joined = optionalYear(body.joined, 'year joined') ?? schoolYear();

    if (!body.classId) bad('Choose a class.');
    const cls = await loadClass(db, request.user.schoolId, body.classId);

    const result = await tx(db, async (client) => {
      // One learner at a time per school, so two adds cannot take one number.
      await client.query('select id from schools where id = $1 for update', [request.user.schoolId]);
      const existing = await client.query('select adm from learners where school_id = $1', [
        request.user.schoolId,
      ]);
      const adm = nextAdmissionNumber(
        existing.rows.map((r) => ({ adm: r.adm })),
        Number(String(schoolYear()).slice(2))
      );

      const inserted = await client.query(
        `insert into learners (school_id, adm, name, class_id, gender, guardian_name, guardian_phone, joined)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
        [request.user.schoolId, adm, name, cls.id, gender, guardian, phone, joined]
      );
      const learner = inserted.rows[0];

      const term = await currentTerm(client, request.user.schoolId);
      const total = cls.curriculum === 'CBE' ? 22500 : 28500;
      const invoice = await client.query(
        `insert into invoices (school_id, learner_id, term_id, total)
         values ($1, $2, $3, $4) returning id`,
        [request.user.schoolId, learner.id, term.id, total]
      );
      await client.query(
        `insert into invoice_items (invoice_id, description, amount) values
           ($1, 'Tuition', $2),
           ($1, 'Activity & lunch', $3)`,
        [invoice.rows[0].id, total - 4500, 4500]
      );

      await audit(client, {
        schoolId: request.user.schoolId,
        actorId: request.user.id,
        action: 'learner.create',
        table: 'learners',
        rowId: learner.id,
        after: { adm, name, classId: cls.id, gender, joined },
        ip: request.ip,
      });

      return { learner, invoiceId: invoice.rows[0].id, total };
    });

    return {
      learner: learnerDto({ ...result.learner, class_name: cls.name }),
      invoice: { id: result.invoiceId, total: result.total },
    };
  });

  // Bulk import learners. Body: { learners: [...] } or { csv: '...' }.
  app.post('/api/learners/bulk', async (request) => {
    assertLearnerCreate(request.user, request.user.schoolId);
    const body = request.body || {};
    let items = Array.isArray(body.learners) ? body.learners : [];
    if (body.csv) {
      items = parseCsv(body.csv);
    }
    if (!items.length) bad('No learners to import.');
    if (items.length > 500) bad('Import at most 500 learners at a time.');

    const classes = await db.query('select id, name from classes where school_id = $1', [request.user.schoolId]);
    const byName = new Map(classes.rows.map((c) => [String(c.name).toLowerCase(), c.id]));
    const byId = new Map(classes.rows.map((c) => [String(c.id), c.id]));

    const created = await tx(db, async (client) => {
      await client.query('select id from schools where id = $1 for update', [request.user.schoolId]);
      const existing = await client.query('select adm from learners where school_id = $1', [request.user.schoolId]);
      const adms = existing.rows.map((r) => ({ adm: r.adm }));
      const year2 = Number(String(schoolYear()).slice(2));
      const term = await currentTerm(client, request.user.schoolId);
      const results = [];
      for (const it of items) {
        const name = String(it.name || '').trim();
        if (!name) continue;
        const classId = byId.get(String(it.classId || '')) || byName.get(String(it.className || it.class || '').toLowerCase());
        if (!classId) { results.push({ name, error: 'Unknown class' }); continue; }
        const clsRow = classes.rows.find((c) => c.id === classId);
        // need curriculum; fetch
        const clsFull = await client.query('select curriculum from classes where id = $1', [classId]);
        const curriculum = clsFull.rows[0]?.curriculum || 'CBE';
        const gender = ['F', 'M'].includes(it.gender) ? it.gender : 'F';
        const guardian = String(it.guardian || '').trim();
        const phone = String(it.phone || '').trim();
        const joined = it.joined ? Number(it.joined) : schoolYear();
        const adm = nextAdmissionNumber(adms, year2);
        adms.push({ adm });
        const inserted = await client.query(
          `insert into learners (school_id, adm, name, class_id, gender, guardian_name, guardian_phone, joined)
           values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
          [request.user.schoolId, adm, name, classId, gender, guardian, phone, joined]
        );
        const learner = inserted.rows[0];
        const total = curriculum === 'CBE' ? 22500 : 28500;
        const invoice = await client.query(
          `insert into invoices (school_id, learner_id, term_id, total) values ($1, $2, $3, $4) returning id`,
          [request.user.schoolId, learner.id, term.id, total]
        );
        await client.query(
          `insert into invoice_items (invoice_id, description, amount) values ($1, 'Tuition', $2), ($1, 'Activity & lunch', $3)`,
          [invoice.rows[0].id, total - 4500, 4500]
        );
        await audit(client, {
          schoolId: request.user.schoolId,
          actorId: request.user.id,
          action: 'learner.create',
          table: 'learners',
          rowId: learner.id,
          after: { adm, name, classId, gender, joined },
          ip: request.ip,
        });
        results.push({ adm, name, classId, ok: true });
      }
      return results;
    });

    const ok = created.filter((r) => r.ok).length;
    const errors = created.filter((r) => r.error);
    return { created: ok, errors, total: items.length };
  });

  app.patch('/api/learners/:id', async (request) => {
    const before = await loadLearner(db, request.user.schoolId, request.params.id);
    assertLearnerWrite(request.user, before);

    const body = request.body || {};
    const changes = {};
    if (body.name !== undefined) changes.name = requiredText(body.name, 'learner name', 120);
    if (body.classId !== undefined) {
      const cls = await loadClass(db, request.user.schoolId, body.classId);
      changes.class_id = cls.id;
    }
    if (body.gender !== undefined) {
      if (!GENDERS.includes(body.gender)) bad('Choose F or M for the gender.');
      changes.gender = body.gender;
    }
    if (body.guardian !== undefined) changes.guardian_name = text(body.guardian, 120);
    if (body.phone !== undefined) changes.guardian_phone = optionalPhone(body.phone, 'guardian phone');
    if (body.active !== undefined) changes.active = Boolean(body.active);
    if (!Object.keys(changes).length) bad('There is nothing to change.');

    const fields = Object.keys(changes);
    const values = fields.map((f) => changes[f]);
    const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');

    const updated = await db.query(
      `update learners set ${sets} where id = $1 and school_id = $${fields.length + 2} returning *`,
      [request.params.id, ...values, request.user.schoolId]
    );
    if (!updated.rowCount) notFound();

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'learner.update',
      table: 'learners',
      rowId: request.params.id,
      before,
      after: changes,
      ip: request.ip,
    });

    const learner = await loadLearner(db, request.user.schoolId, request.params.id);
    return { learner };
  });

  // Soft delete: the row stays for the audit trail and for old reports.
  app.delete('/api/learners/:id', async (request) => {
    const learner = await loadLearner(db, request.user.schoolId, request.params.id);
    assertLearnerWrite(request.user, learner);
    const done = await db.query(
      `update learners set deleted_at = now(), active = false
        where id = $1 and school_id = $2 and deleted_at is null
        returning id`,
      [learner.id, request.user.schoolId]
    );
    if (!done.rowCount) conflict('That learner is already deleted.');

    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'learner.delete',
      table: 'learners',
      rowId: learner.id,
      before: learner,
      ip: request.ip,
    });
    return { ok: true, id: learner.id };
  });
}

function parseCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ''));
  const idx = (name) => header.findIndex((h) => h === name || h.includes(name));
  const nameI = idx('name');
  const classI = idx('class');
  const genderI = idx('gender');
  const guardianI = idx('guardian');
  const phoneI = idx('phone');
  const joinedI = idx('joined');
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    out.push({
      name: nameI >= 0 ? cols[nameI] : '',
      className: classI >= 0 ? cols[classI] : '',
      gender: genderI >= 0 ? cols[genderI] : '',
      guardian: guardianI >= 0 ? cols[guardianI] : '',
      phone: phoneI >= 0 ? cols[phoneI] : '',
      joined: joinedI >= 0 ? cols[joinedI] : '',
    });
  }
  return out;
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}
