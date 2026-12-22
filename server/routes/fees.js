// Fees. Money is checked inside one transaction with a row lock, so two clicks
// at the same moment cannot both pass the balance check.
import {
  assertArea,
  assertInvoiceRead,
  assertInvoiceWrite,
  assertPaymentWrite,
} from '../access.js';
import { validatePayment } from '../../src/lib/rules.js';
import { AppError, bad, conflict, notFound } from '../errors.js';
import { tx } from '../db.js';
import { audit } from '../audit.js';
import { invoiceDto } from '../dto.js';
import { invoiceWithDetails, isUuid, loadInvoice, loadLearner } from '../rows.js';
import { optionalDate, requiredText, text, wholeKsh } from '../util.js';

const METHODS = ['M-Pesa', 'Bank', 'Cash', 'Cheque'];

export default async function feeRoutes(app) {
  const db = app.db;

  // Every invoice of one learner, with its items and payments.
  app.get('/api/invoices', async (request) => {
    assertArea(request.user, 'fees');
    const learnerId = request.query?.learnerId;
    if (!isUuid(learnerId)) bad('Choose a learner.');
    const learner = await loadLearner(db, request.user.schoolId, learnerId);

    const rows = await db.query(
      `select i.*, t.label as term_label
         from invoices i join terms t on t.id = i.term_id
        where i.learner_id = $1 and i.school_id = $2
        order by t.year desc, t.label desc`,
      [learner.id, request.user.schoolId]
    );
    if (!rows.rowCount) return { learner, invoices: [] };

    // A parent may read only a linked child. A row check per invoice keeps it true.
    for (const row of rows.rows) {
      assertInvoiceRead(
        request.user,
        {
          learnerId: row.learner_id,
          classId: learner.classId,
          schoolId: row.school_id,
        },
        request.links
      );
    }
    return {
      learner,
      invoices: await Promise.all(rows.rows.map((row) => invoiceWithDetails(db, row))),
    };
  });

  app.get('/api/invoices/:id', async (request) => {
    const row = await loadInvoice(db, request.user.schoolId, request.params.id);
    const learner = await loadLearner(db, request.user.schoolId, row.learner_id);
    assertInvoiceRead(
      request.user,
      { learnerId: row.learner_id, classId: learner.classId, schoolId: row.school_id },
      request.links
    );
    return { invoice: await invoiceWithDetails(db, row) };
  });

  app.post('/api/invoices', async (request) => {
    assertInvoiceWrite(request.user, { schoolId: request.user.schoolId });
    const body = request.body || {};
    const learner = await loadLearner(db, request.user.schoolId, body.learnerId);
    if (!isUuid(body.termId)) bad('Choose a term.');
    const term = await db.query('select id from terms where id = $1 and school_id = $2', [
      body.termId,
      request.user.schoolId,
    ]);
    if (!term.rowCount) notFound('That term is not in your school.');

    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) bad('Add at least one invoice item.');
    if (items.length > 20) bad('An invoice can hold at most 20 items.');
    const cleanItems = items.map((item) => {
      const description = requiredText(item?.description, 'item description', 120);
      const amount = wholeKsh(item?.amount, 'item amount');
      return { description, amount };
    });
    const total = cleanItems.reduce((sum, item) => sum + item.amount, 0);
    if (total > 10_000_000) bad('The invoice total is too large.');

    const created = await tx(db, async (client) => {
      const invoice = await client.query(
        `insert into invoices (school_id, learner_id, term_id, total)
         values ($1, $2, $3, $4) returning id`,
        [request.user.schoolId, learner.id, body.termId, total]
      );
      // Bulk insert all items in one query (avoids an N+1).
      if (cleanItems.length) {
        const vals = [];
        const ph = cleanItems.map((item, i) => {
          const b = i * 3;
          vals.push(invoice.rows[0].id, item.description, item.amount);
          return `($${b + 1},$${b + 2},$${b + 3})`;
        }).join(',');
        await client.query(`insert into invoice_items (invoice_id, description, amount) values ${ph}`, vals);
      }
      await audit(client, {
        schoolId: request.user.schoolId,
        actorId: request.user.id,
        action: 'invoice.create',
        table: 'invoices',
        rowId: invoice.rows[0].id,
        after: { learnerId: learner.id, total, items: cleanItems },
        ip: request.ip,
      });
      return invoice.rows[0].id;
    });

    const row = await loadInvoice(db, request.user.schoolId, created);
    return { invoice: await invoiceWithDetails(db, row) };
  });

  app.post('/api/invoices/:id/payments', async (request) => {
    const body = request.body || {};
    const invoiceId = request.params.id;
    if (!isUuid(invoiceId)) notFound();

    const existing = await loadInvoice(db, request.user.schoolId, invoiceId);
    assertPaymentWrite(request.user, { schoolId: existing.school_id });

    const amount = wholeKsh(body.amount, 'amount paid');
    const reference = text(body.reference, 60).toUpperCase();
    const method = METHODS.includes(body.method) ? body.method : 'Cash';
    const paidOn = optionalDate(body.paidOn, 'payment date');
    if (!reference) bad('Enter the receipt number.');
    if (!/^[A-Z0-9-]{2,60}$/.test(reference)) {
      bad('Use letters, numbers and dashes in the receipt number.');
    }

    const saved = await tx(db, async (client) => {
      // Lock the invoice, so the balance cannot change under this request.
      const locked = await client.query(
        'select * from invoices where id = $1 and school_id = $2 for update',
        [invoiceId, request.user.schoolId]
      );
      if (!locked.rowCount) notFound();

      const paid = await client.query(
        'select coalesce(sum(amount), 0)::int as paid from payments where invoice_id = $1',
        [invoiceId]
      );
      const balance = Math.max(0, locked.rows[0].total - paid.rows[0].paid);
      const refs = await client.query(
        'select reference from payments where school_id = $1 and reference is not null',
        [request.user.schoolId]
      );

      const problem = validatePayment({
        amount,
        balance,
        ref: reference,
        existingRefs: refs.rows.map((r) => r.reference),
      });
      if (problem) {
        throw new AppError(problem.includes('already') ? 409 : 400, 'bad_payment', problem);
      }

      const payment = await client.query(
        `insert into payments (school_id, invoice_id, amount, method, reference, paid_on, recorded_by)
         values ($1, $2, $3, $4, $5, coalesce($6::date, current_date), $7)
         returning *`,
        [
          request.user.schoolId,
          invoiceId,
          amount,
          method,
          reference,
          paidOn,
          request.user.id,
        ]
      );
      await audit(client, {
        schoolId: request.user.schoolId,
        actorId: request.user.id,
        action: 'payment.create',
        table: 'payments',
        rowId: payment.rows[0].id,
        after: { invoiceId, amount, method, reference },
        ip: request.ip,
      });
      return payment.rows[0];
    });

    const row = await loadInvoice(db, request.user.schoolId, invoiceId);
    const invoice = await invoiceWithDetails(db, row);
    return { payment: { id: saved.id, amount: saved.amount, reference: saved.reference }, invoice };
  });
}
