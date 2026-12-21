import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { pageWindow, requiredText, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';
import { mpesaConfigured, stkPush } from '../mpesa.js';

export default async function paymentsRoutes(app) {
  const db = app.db;

  app.get('/api/mpesa/status', async () => ({ configured: mpesaConfigured() }));

  app.get('/api/mpesa/transactions', async (request) => {
    assertArea(request.user, 'fees');
    const total = await db.query('select count(*)::int as n from mpesa_transactions where school_id = $1', [request.user.schoolId]);
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await db.query(
      `select * from mpesa_transactions where school_id = $1 order by created_at desc limit ${window.size} offset ${window.offset}`,
      [request.user.schoolId]
    );
    return { transactions: rows.rows.map(txDto), page: window.page, pages: window.pages, total: total.rows[0].n };
  });

  app.post('/api/mpesa/stkpush', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can initiate payments.');
    assertArea(request.user, 'fees');
    if (!mpesaConfigured()) throw new AppError(503, 'not_configured', 'M-Pesa is not configured.');
    const body = request.body || {};
    const phone = requiredText(body.phone, 'phone', 20).replace(/\D/g, '');
    const amount = Number(body.amount);
    if (!amount || amount <= 0) bad('Enter a valid amount.');
    const accountReference = text(body.accountReference, 40) || 'School Fees';
    const description = text(body.description, 80) || 'School fees payment';
    const inserted = await db.query(
      `insert into mpesa_transactions (school_id, phone, amount, account_reference, description, status)
       values ($1,$2,$3,$4,$5,'pending') returning *`,
      [request.user.schoolId, phone, amount, accountReference, description]
    );
    let data;
    try {
      data = await stkPush({ phone, amount, accountReference, description });
    } catch (e) {
      await db.query(`update mpesa_transactions set status='failed', result_desc=$2, updated_at=now() where id=$1`, [inserted.rows[0].id, e.message]);
      throw new AppError(502, 'mpesa_error', e.message);
    }
    await db.query(
      `update mpesa_transactions set checkout_request_id=$2, merchant_request_id=$3, updated_at=now() where id=$1`,
      [inserted.rows[0].id, data.CheckoutRequestID || null, data.MerchantRequestID || null]
    );
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'mpesa.stkpush', table: 'mpesa_transactions', rowId: inserted.rows[0].id, after: { phone, amount }, ip: request.ip });
    return { ok: true, checkoutRequestId: data.CheckoutRequestID, customerMessage: data.CustomerMessage };
  });

  // Daraja callback (no auth)
  app.post('/api/mpesa/callback', async (request) => {
    const body = request.body || {};
    const stk = body?.Body?.stkCallback;
    if (!stk) return { ResultCode: 0, ResultDesc: 'Accepted' };
    const checkoutId = stk.CheckoutRequestID;
    const resultCode = stk.ResultCode;
    const resultDesc = stk.ResultDesc;
    let receipt = null;
    if (Array.isArray(stk.CallbackMetadata?.Item)) {
      const item = stk.CallbackMetadata.Item.find((i) => i.Name === 'MpesaReceiptNumber');
      if (item) receipt = item.Value;
    }
    const status = resultCode === 0 ? 'success' : (resultCode === 1032 ? 'cancelled' : 'failed');
    await db.query(
      `update mpesa_transactions
         set status=$2, result_code=$3, result_desc=$4, mpesa_receipt=$5, updated_at=now()
       where checkout_request_id=$1`,
      [checkoutId, status, resultCode, resultDesc, receipt]
    );
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  });
}

function txDto(row) {
  return { id: row.id, phone: row.phone, amount: Number(row.amount), accountReference: row.account_reference, description: row.description, checkoutRequestId: row.checkout_request_id, status: row.status, resultCode: row.result_code, resultDesc: row.result_desc, mpesaReceipt: row.mpesa_receipt, createdAt: row.created_at };
}