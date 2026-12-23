import { assertArea } from '../access.js';
import { AppError, bad } from '../errors.js';
import { audit } from '../audit.js';
import { isSmsConfigured, sendSms } from '../sms.js';
import { requiredText } from '../util.js';
import { normalizeKenyanPhone } from '../safety.js';
import { canManage } from '../../src/lib/rules.js';

export default async function smsRoutes(app) {
  const db = app.db;

  app.get('/api/sms/status', async () => ({ configured: isSmsConfigured() }));

  // A person can send at most 10 batches a minute, and 50 numbers a batch.
  const limited = { config: { rateLimit: { max: Number(process.env.SMS_RATE_MAX) || 10, timeWindow: '1 minute' } } };

  app.post('/api/sms/send', limited, async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can send SMS.');
    assertArea(request.user, 'settings');
    if (!isSmsConfigured()) throw new AppError(503, 'not_configured', 'SMS is not configured.');
    const body = request.body || {};
    const given = Array.isArray(body.to) ? body.to : String(body.to || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!given.length) bad('Enter at least one phone number.');
    if (given.length > 50) bad('Send to at most 50 numbers at a time.');
    const to = [];
    for (const raw of given) {
      const phone = normalizeKenyanPhone(raw);
      if (!phone) bad(`"${String(raw).slice(0, 20)}" is not a Kenyan mobile number.`);
      if (!to.includes(`+${phone}`)) to.push(`+${phone}`);
    }
    const message = requiredText(body.message, 'message', 480);
    let result;
    try {
      result = await sendSms({ to, message });
    } catch (e) {
      throw new AppError(502, 'sms_error', e.message);
    }
    // One bulk insert instead of one query per phone (avoids an N+1).
    if (to.length) {
      const vals = [];
      const ph = to.map((phone, i) => {
        const b = i * 4;
        vals.push(request.user.schoolId, phone, message, 'sent');
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4})`;
      }).join(',');
      await db.query(`insert into sms_log (school_id, to_phone, message, status) values ${ph}`, vals);
    }
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'sms.send', table: 'sms_log', rowId: null, after: { count: to.length }, ip: request.ip });
    return { ok: true, result };
  });
}