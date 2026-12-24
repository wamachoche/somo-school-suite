import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { invoiceWithDetails, isUuid, loadInvoice } from '../rows.js';
import { pageWindow, requiredText, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';
import { mpesaConfigured, stkPush } from '../mpesa.js';
import { MPESA_MAX_AMOUNT, assertStaffRole, normalizeKenyanPhone } from '../safety.js';

export default async function paymentsRoutes(app) {
  const db = app.db;

  app.get('/api/mpesa/status', async () => ({ configured: mpesaConfigured() }));

  app.get('/api/mpesa/transactions', async (request) => {
    assertArea(request.user, 'fees');
    // Phone numbers and receipts are for the school office, not for parents.
    assertStaffRole(request.user.role, 'Only school staff can see M-Pesa transactions.');
    const total = await db.query('select count(*)::int as n from mpesa_transactions where school_id = $1', [request.user.schoolId]);
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await db.query(
      `select * from mpesa_transactions where school_id = $1 order by created_at desc limit ${window.size} offset ${window.offset}`,
      [request.user.schoolId]
    );
    return { transactions: rows.rows.map(txDto), page: window.page, pages: window.pages, total: total.rows[0].n };
  });

  app.post('/api/mpesa/stkpush', { config: { rateLimit: { max: Number(process.env.STK_RATE_MAX) || 10, timeWindow: '1 minute' } } }, async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can initiate payments.');
    assertArea(request.user, 'fees');
    if (!mpesaConfigured()) throw new AppError(503, 'not_configured', 'M-Pesa is not configured.');
    const body = request.body || {};
    const phone = normalizeKenyanPhone(requiredText(body.phone, 'phone', 20));
    if (!phone) bad('Enter a Kenyan mobile number, for example 0712 345 678.');
    const amount = Number(body.amount);
    if (!Number.isInteger(amount) || amount < 1 || amount > MPESA_MAX_AMOUNT) {
      bad(`Enter a whole amount from 1 to ${MPESA_MAX_AMOUNT} Ksh.`);
    }
    // An invoice is optional. When given, it must be this school's and the
    // payment may not exceed what is still owed on it.
    let invoiceId = null;
    if (body.invoiceId !== undefined && body.invoiceId !== null && body.invoiceId !== '') {
      if (!isUuid(body.invoiceId)) bad('Choose a valid invoice.');
      const invoice = await loadInvoice(db, request.user.schoolId, body.invoiceId);
      const detail = await invoiceWithDetails(db, invoice);
      if (amount > Number(detail.balance)) bad(`The amount is more than the balance of ${detail.balance} Ksh.`);
      invoiceId = invoice.id;
    }
    const accountReference = text(body.accountReference, 40) || 'School Fees';
    const description = text(body.description, 80) || 'School fees payment';
    const inserted = await db.query(
      `insert into mpesa_transactions (school_id, phone, amount, account_reference, description, status, invoice_id)
       values ($1,$2,$3,$4,$5,'pending',$6) returning *`,
      [request.user.schoolId, phone, amount, accountReference, description, invoiceId]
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
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'mpesa.stkpush', table: 'mpesa_transactions', rowId: inserted.rows[0].id, after: { phone, amount, invoiceId }, ip: request.ip });
    return { ok: true, checkoutRequestId: data.CheckoutRequestID, customerMessage: data.CustomerMessage };
  });
}

function txDto(row) {
  return { id: row.id, phone: row.phone, amount: Number(row.amount), accountReference: row.account_reference, description: row.description, checkoutRequestId: row.checkout_request_id, status: row.status, resultCode: row.result_code, resultDesc: row.result_desc, mpesaReceipt: row.mpesa_receipt, invoiceId: row.invoice_id, credited: Boolean(row.applied_payment_id), createdAt: row.created_at };
}