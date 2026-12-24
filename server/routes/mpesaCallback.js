// The Daraja callback. Safaricom calls it with no session and no cookie, so it
// is registered outside the signed-in area. Daraja does not sign callbacks, so
// three things stand in for a signature:
//   1. the URL carries a secret that only Safaricom and this server know;
//   2. the callback must match a transaction we started, with the same amount;
//   3. we ask Safaricom directly (STK query) before we call it paid.
// A settled transaction is never changed again, and a receipt number can only
// settle one transaction.
import { AppError } from '../errors.js';
import { audit } from '../audit.js';
import { tx } from '../db.js';
import { stkQuery } from '../mpesa.js';
import { callbackClaimsPayment, parseStkCallback, secretMatches } from '../safety.js';

const ACK = { ResultCode: 0, ResultDesc: 'Accepted' };

// Credit the invoice the payment was started for. It never throws for a
// business reason: if the money cannot be applied, the transaction stays
// "success" with a note, and the office records the payment by hand.
async function creditInvoice(client, row, receipt, ip) {
  const note = async (message) => {
    await client.query('update mpesa_transactions set result_desc = $2 where id = $1', [row.id, message]);
  };
  const reference = String(receipt || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,60}$/.test(reference)) return note('Paid, but the receipt number is unusual. Record it on the invoice by hand.');

  // Lock the invoice, so two payments cannot both use the same balance.
  const locked = await client.query('select * from invoices where id = $1 and school_id = $2 for update', [
    row.invoice_id,
    row.school_id,
  ]);
  if (!locked.rowCount) return note('Paid, but the invoice no longer exists. Record it by hand.');
  const paid = await client.query('select coalesce(sum(amount), 0)::int as paid from payments where invoice_id = $1', [
    row.invoice_id,
  ]);
  const balance = Math.max(0, locked.rows[0].total - paid.rows[0].paid);
  const amount = Number(row.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > balance) {
    return note('Paid, but it is more than the invoice balance. Record it by hand.');
  }

  const inserted = await client.query(
    `insert into payments (school_id, invoice_id, amount, method, reference, paid_on, recorded_by)
     values ($1, $2, $3, 'M-Pesa', $4, current_date, null)
     on conflict do nothing
     returning id`,
    [row.school_id, row.invoice_id, amount, reference]
  );
  if (!inserted.rowCount) return note('Paid, but this receipt number is already on a payment. Check the invoice.');

  await client.query('update mpesa_transactions set applied_payment_id = $2 where id = $1', [row.id, inserted.rows[0].id]);
  await audit(client, {
    schoolId: row.school_id,
    actorId: null,
    action: 'payment.create',
    table: 'payments',
    rowId: inserted.rows[0].id,
    after: { invoiceId: row.invoice_id, amount, method: 'M-Pesa', reference },
    ip,
  });
}

export default async function mpesaCallbackRoutes(app) {
  const db = app.db;

  app.post('/api/mpesa/callback/:secret', async (request) => {
    // A wrong or missing secret looks like a route that does not exist.
    if (!secretMatches(request.params.secret, process.env.MPESA_CALLBACK_SECRET)) {
      throw new AppError(404, 'not_found', 'Not found.');
    }
    const parsed = parseStkCallback(request.body);
    if (!parsed) return ACK;

    const found = await db.query('select * from mpesa_transactions where checkout_request_id = $1 limit 1', [
      parsed.checkoutId,
    ]);
    if (!found.rowCount) return ACK;
    const row = found.rows[0];
    if (row.status !== 'pending') return ACK;

    let status = parsed.resultCode === 0 ? 'success' : parsed.resultCode === 1032 ? 'cancelled' : 'failed';
    let desc = parsed.resultDesc;
    let verified = false;

    if (status === 'success') {
      if (!callbackClaimsPayment(parsed, row.amount)) {
        status = 'failed';
        desc = 'The callback did not match the payment that was requested.';
      } else {
        try {
          const check = await stkQuery(parsed.checkoutId);
          if (Number(check.ResultCode) === 0) {
            verified = true;
          } else {
            status = 'failed';
            desc = 'Safaricom did not confirm this payment.';
          }
        } catch (error) {
          // We cannot confirm it right now. Leave it pending, never assume paid.
          request.log.warn({ checkoutId: parsed.checkoutId }, 'M-Pesa payment could not be verified');
          return ACK;
        }
      }
    }

    try {
      await tx(db, async (client) => {
        const updated = await client.query(
          `update mpesa_transactions
              set status = $2, result_code = $3, result_desc = $4, mpesa_receipt = $5,
                  verified_at = case when $6 then now() else null end, updated_at = now()
            where id = $1 and status = 'pending'
            returning id`,
          [row.id, status, parsed.resultCode, desc, status === 'success' ? parsed.receipt : null, verified]
        );
        if (!updated.rowCount) return;
        await audit(client, {
          schoolId: row.school_id,
          actorId: null,
          action: `mpesa.${status}`,
          table: 'mpesa_transactions',
          rowId: row.id,
          after: { amount: Number(row.amount), receipt: status === 'success' ? parsed.receipt : null },
          ip: request.ip,
        });
        if (verified && row.invoice_id) {
          await creditInvoice(client, row, parsed.receipt, request.ip);
        }
      });
    } catch (error) {
      if (error.code !== '23505') throw error;
      // This receipt already settled another transaction. Refuse the replay.
      await db.query(
        `update mpesa_transactions
            set status = 'failed', result_desc = 'Duplicate receipt number.', updated_at = now()
          where id = $1 and status = 'pending'`,
        [row.id]
      );
    }
    return ACK;
  });
}
