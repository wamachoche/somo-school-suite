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
import { stkQuery } from '../mpesa.js';
import { callbackClaimsPayment, parseStkCallback, secretMatches } from '../safety.js';

const ACK = { ResultCode: 0, ResultDesc: 'Accepted' };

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
      const updated = await db.query(
        `update mpesa_transactions
            set status = $2, result_code = $3, result_desc = $4, mpesa_receipt = $5,
                verified_at = case when $6 then now() else null end, updated_at = now()
          where id = $1 and status = 'pending'
          returning id`,
        [row.id, status, parsed.resultCode, desc, status === 'success' ? parsed.receipt : null, verified]
      );
      if (updated.rowCount) {
        await audit(db, {
          schoolId: row.school_id,
          actorId: null,
          action: `mpesa.${status}`,
          table: 'mpesa_transactions',
          rowId: row.id,
          after: { amount: Number(row.amount), receipt: status === 'success' ? parsed.receipt : null },
          ip: request.ip,
        });
      }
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
