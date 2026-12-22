import { AppError, bad } from '../errors.js';
import { isEmailConfigured, getSender, sendEmail } from '../email.js';

export default async function emailRoutes(app) {
  // Send a test email to confirm Resend is wired up. Admins only.
  app.post('/api/email/test', async (request) => {
    if (!['super_admin', 'school_admin', 'admin'].includes(request.user.role)) {
      throw new AppError(403, 'area_denied', 'Only a school admin can send a test email.');
    }
    const body = request.body || {};
    // The test goes to the signed-in admin only, so this cannot be used to
    // send mail to strangers.
    const to = request.user.email;
    if (!to) bad('Your account has no email address.');
    if (!isEmailConfigured()) {
      throw new AppError(503, 'email_not_configured', 'Resend is not configured. Set RESEND_API_KEY.');
    }
    const result = await sendEmail({
      to,
      subject: 'Somo test email',
      html: '<p>This is a test email from Somo School Suite. If you received it, Resend is working.</p>',
      text: 'This is a test email from Somo School Suite. If you received it, Resend is working.',
    });
    if (result.error) {
      throw new AppError(502, 'email_failed', result.error.message || 'The email could not be sent.');
    }
    return { ok: true, id: result.data?.id, from: getSender() };
  });

  app.get('/api/email/status', async () => {
    return { configured: isEmailConfigured(), sender: getSender() };
  });
}