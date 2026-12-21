import { assertArea } from '../access.js';
import { AppError, bad } from '../errors.js';
import { audit } from '../audit.js';
import { isSmsConfigured, sendSms } from '../sms.js';
import { requiredText, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';

export default async function smsRoutes(app) {
  const db = app.db;

  app.get('/api/sms/status', async () => ({ configured: isSmsConfigured() }));

  app.post('/api/sms/send', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can send SMS.');
    assertArea(request.user, 'settings');
    if (!isSmsConfigured()) throw new AppError(503, 'not_configured', 'SMS is not configured.');
    const body = request.body || {};
    const to = Array.isArray(body.to) ? body.to : String(body.to || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!to.length) bad('Enter at least one phone number.');
    const message = requiredText(body.message, 'message', 480);
    let result;
    try {
      result = await sendSms({ to, message });
    } catch (e) {
      throw new AppError(502, 'sms_error', e.message);
    }
    for (const phone of to) {
      await db.query('insert into sms_log (school_id, to_phone, message, status) values ($1,$2,$3,$4)', [request.user.schoolId, phone, message, 'sent']);
    }
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'sms.send', table: 'sms_log', rowId: null, after: { count: to.length }, ip: request.ip });
    return { ok: true, result };
  });
}