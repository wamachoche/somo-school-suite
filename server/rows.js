// Loaders that turn an id from the URL into a checked row.
// An invalid id is a 404, the same as a row the user may not see, so the API
// never confirms that a record exists.
import { notFound } from './errors.js';
import { learnerDto, invoiceDto, paymentDto } from './dto.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value) => UUID_RE.test(String(value || ''));

export async function loadLearner(db, schoolId, id) {
  if (!isUuid(id)) notFound();
  const { rows } = await db.query(
    `select l.*, c.name as class_name
       from learners l
       join classes c on c.id = l.class_id
      where l.id = $1 and l.school_id = $2 and l.deleted_at is null
      limit 1`,
    [id, schoolId]
  );
  if (!rows.length) notFound();
  return learnerDto(rows[0]);
}

export async function loadInvoice(db, schoolId, id) {
  if (!isUuid(id)) notFound();
  const { rows } = await db.query(
    `select i.*, t.label as term_label
       from invoices i
       join terms t on t.id = i.term_id
      where i.id = $1 and i.school_id = $2
      limit 1`,
    [id, schoolId]
  );
  if (!rows.length) notFound();
  return rows[0];
}

export async function invoiceWithDetails(db, row) {
  const [items, payments] = await Promise.all([
    db.query(
      'select id, description, amount from invoice_items where invoice_id = $1 order by id',
      [row.id]
    ),
    db.query(
      'select * from payments where invoice_id = $1 order by paid_on, created_at',
      [row.id]
    ),
  ]);
  return invoiceDto(row, {
    items: items.rows.map((i) => ({ id: i.id, description: i.description, amount: i.amount })),
    payments: payments.rows.map(paymentDto),
  });
}

export async function currentTerm(db, schoolId) {
  const { rows } = await db.query(
    `select id, label, year, is_current
       from terms
      where school_id = $1
      order by is_current desc, year desc, label desc
      limit 1`,
    [schoolId]
  );
  if (!rows.length) notFound('This school has no term yet.');
  return rows[0];
}
