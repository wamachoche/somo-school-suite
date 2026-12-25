// Fee templates and bursaries. The pure functions are tested without a database.
import { bad } from './errors.js';

export const MAX_ITEMS = 12;
export const MAX_TERM_TOTAL = 5_000_000;

// What a learner is charged when a school has set no template.
export function defaultItems(curriculum) {
  const total = curriculum === 'CBE' ? 22500 : 28500;
  return [
    { description: 'Tuition', amount: total - 4500 },
    { description: 'Activity & lunch', amount: 4500 },
  ];
}

export function cleanFeeItems(raw) {
  if (!Array.isArray(raw) || raw.length < 1) bad('Add at least one fee item.');
  if (raw.length > MAX_ITEMS) bad(`A fee structure can hold at most ${MAX_ITEMS} items.`);
  const items = raw.map((item) => {
    const description = String(item?.description ?? '').trim();
    if (!description || description.length > 60) bad('Each fee item needs a name of up to 60 letters.');
    const amount = item?.amount;
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0 || amount > 1_000_000) {
      bad('Each fee amount must be a whole number of shillings from 0 to 1,000,000.');
    }
    return { description, amount };
  });
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  if (total < 1) bad('The fee structure must add up to more than 0.');
  if (total > MAX_TERM_TOTAL) bad('The fee structure total is too large.');
  return items;
}

// Takes a percentage off every item, rounding each to whole shillings.
export function applyBursary(items, percent) {
  const p = Number(percent);
  if (!Number.isInteger(p) || p < 1) return items;
  return items.map((i) => ({ description: i.description, amount: Math.round((i.amount * (100 - Math.min(p, 100))) / 100) }));
}

// The items to invoice for a learner this term: the class template (or the
// built-in default), less the learner's bursary.
export async function itemsForLearner(db, schoolId, cls, learnerId) {
  const tpl = await db.query('select items from fee_structures where school_id = $1 and class_id = $2', [
    schoolId,
    cls.id,
  ]);
  let items = defaultItems(cls.curriculum);
  if (tpl.rowCount) {
    try {
      items = cleanFeeItems(tpl.rows[0].items);
    } catch {
      // A damaged template falls back to the default.
    }
  }
  const b = learnerId
    ? await db.query('select percent from bursaries where school_id = $1 and learner_id = $2', [schoolId, learnerId])
    : { rowCount: 0 };
  return b.rowCount ? applyBursary(items, b.rows[0].percent) : items;
}

async function insertItems(client, invoiceId, items) {
  const vals = [];
  const ph = items
    .map((item, i) => {
      vals.push(invoiceId, item.description, item.amount);
      return `($${i * 3 + 1},$${i * 3 + 2},$${i * 3 + 3})`;
    })
    .join(',');
  await client.query(`insert into invoice_items (invoice_id, description, amount) values ${ph}`, vals);
}

export async function createTermInvoice(client, { schoolId, learnerId, termId, cls }) {
  const items = await itemsForLearner(client, schoolId, cls, learnerId);
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  const invoice = await client.query(
    `insert into invoices (school_id, learner_id, term_id, total) values ($1, $2, $3, $4) returning id`,
    [schoolId, learnerId, termId, total]
  );
  await insertItems(client, invoice.rows[0].id, items);
  return { id: invoice.rows[0].id, total };
}

// Rebuild the learner's invoice for a term from the template and bursary, but
// only when nothing has been paid on it, so recorded money is never disturbed.
export async function rebuildUnpaidInvoice(client, { schoolId, learnerId, termId, cls }) {
  const found = await client.query(
    `select i.id, (select count(*) from payments p where p.invoice_id = i.id)::int as payments
       from invoices i where i.school_id = $1 and i.learner_id = $2 and i.term_id = $3 for update`,
    [schoolId, learnerId, termId]
  );
  if (!found.rowCount || found.rows[0].payments > 0) return false;
  const items = await itemsForLearner(client, schoolId, cls, learnerId);
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  await client.query('delete from invoice_items where invoice_id = $1', [found.rows[0].id]);
  await insertItems(client, found.rows[0].id, items);
  await client.query('update invoices set total = $2 where id = $1', [found.rows[0].id, total]);
  return true;
}
