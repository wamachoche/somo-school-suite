// Send a posted notice to parents by SMS or email.
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { assertArea } from '../access.js';
import { isUuid } from '../rows.js';
import { canManage } from '../../src/lib/rules.js';
import { isSmsConfigured, sendSms } from '../sms.js';
import { isEmailConfigured, sendEmail } from '../email.js';
import { escapeHtml, normalizeKenyanPhone } from '../safety.js';

const MAX_RECIPIENTS = 300;

export default async function announceSendRoutes(app) {
  const db = app.db;

  app.get('/api/announcements/channels', async () => ({ sms: isSmsConfigured(), email: isEmailConfigured() }));

  const limited = { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } };

  app.post('/api/announcements/:id/send', limited, async (request) => {
    assertArea(request.user, 'settings');
    if (!canManage(request.user.role)) {
      throw new AppError(403, 'area_denied', 'Only a school admin can send a notice to parents.');
    }
    if (!isUuid(request.params.id)) notFound();
    const channel = request.body?.channel;
    if (channel !== 'sms' && channel !== 'email') bad('Choose SMS or email.');
    if (channel === 'sms' && !isSmsConfigured()) throw new AppError(503, 'not_configured', 'SMS is not configured.');
    if (channel === 'email' && !isEmailConfigured()) throw new AppError(503, 'not_configured', 'Email is not configured.');

    const schoolId = request.user.schoolId;
    const found = await db.query('select * from announcements where id = $1 and school_id = $2', [
      request.params.id,
      schoolId,
    ]);
    if (!found.rowCount) notFound();
    const note = found.rows[0];
    if (note.audience === 'Teachers') bad('That notice is for teachers, so it is not sent to parents.');
    const school = await db.query('select name from schools where id = $1', [schoolId]);
    const schoolName = school.rows[0]?.name || 'School';

    // Parents with at least one learner still at the school.
    const rows = await db.query(
      `select distinct g.phone, u.email
         from guardians g
         join users u on u.id = g.user_id and u.status = 'active'
         join guardian_learners gl on gl.guardian_id = g.id
         join learners l on l.id = gl.learner_id and l.school_id = $1 and l.deleted_at is null and l.active
        where g.school_id = $1`,
      [schoolId]
    );

    let sent = 0;
    let skipped = 0;
    if (channel === 'sms') {
      const phones = [];
      for (const r of rows.rows) {
        const p = normalizeKenyanPhone(r.phone);
        if (!p) { skipped++; continue; }
        if (!phones.includes(`+${p}`)) phones.push(`+${p}`);
      }
      if (!phones.length) bad('No parent has a valid phone number yet.');
      if (phones.length > MAX_RECIPIENTS) bad(`That is ${phones.length} parents. Send to at most ${MAX_RECIPIENTS} at a time.`);
      const message = `${schoolName}: ${note.title}. ${note.body}`.slice(0, 480);
      for (let i = 0; i < phones.length; i += 50) {
        const batch = phones.slice(i, i + 50);
        try {
          await sendSms({ to: batch, message });
        } catch (e) {
          throw new AppError(502, 'sms_error', `${sent} sent before an error: ${e.message}`);
        }
        sent += batch.length;
        const vals = [];
        const ph = batch.map((phone, j) => {
          const b = j * 4;
          vals.push(schoolId, phone, message, 'sent');
          return `($${b + 1},$${b + 2},$${b + 3},$${b + 4})`;
        }).join(',');
        await db.query(`insert into sms_log (school_id, to_phone, message, status) values ${ph}`, vals);
      }
    } else {
      const emails = [...new Set(rows.rows.map((r) => String(r.email || '').toLowerCase()).filter((e) => e.includes('@')))];
      if (!emails.length) bad('No parent has an email address yet.');
      if (emails.length > MAX_RECIPIENTS) bad(`That is ${emails.length} parents. Send to at most ${MAX_RECIPIENTS} at a time.`);
      const html = `<h2>${escapeHtml(note.title)}</h2><p>${escapeHtml(note.body).replace(/\n/g, '<br>')}</p><p style="color:#777">${escapeHtml(schoolName)}</p>`;
      for (let i = 0; i < emails.length; i += 10) {
        const results = await Promise.all(
          emails.slice(i, i + 10).map((to) =>
            sendEmail({ to, subject: `${schoolName}: ${note.title}`, html, text: `${note.title}\n\n${note.body}` })
          )
        );
        for (const r of results) (r.error ? skipped++ : sent++);
      }
    }

    await audit(db, {
      schoolId,
      actorId: request.user.id,
      action: `announcement.send.${channel}`,
      table: 'announcements',
      rowId: note.id,
      after: { sent, skipped },
      ip: request.ip,
    });
    return { ok: true, sent, skipped };
  });
}
