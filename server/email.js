// Email sending through Resend.
//
// The API key comes from the host environment (RESEND_API_KEY). The user's
// saved secret is named "Agent_Setup", so we also accept that name. The
// sender defaults to Resend's onboarding address, which only delivers to the
// account owner's own address. Set RESEND_FROM to a verified domain address
// once a domain is verified.
import { Resend } from 'resend';

function apiKey() {
  return process.env.RESEND_API_KEY || process.env.Agent_Setup || '';
}

let client = null;
function getClient() {
  const key = apiKey();
  if (!key) return null;
  if (client) return client;
  client = new Resend(key);
  return client;
}

export function isEmailConfigured() {
  return Boolean(apiKey());
}

export function getSender() {
  return process.env.RESEND_FROM || 'onboarding@resend.dev';
}

// Returns { data, error }. The Resend SDK does not throw on API errors, so
// callers must check error before using data.id.
export async function sendEmail({ to, subject, html, text, from, replyTo, idempotencyKey } = {}) {
  const resend = getClient();
  if (!resend) {
    return { data: null, error: new Error('Resend is not configured. Set RESEND_API_KEY.') };
  }
  const payload = {
    from: from || getSender(),
    to: Array.isArray(to) ? to : [to],
    subject: String(subject || ''),
  };
  if (html) payload.html = html;
  if (text) payload.text = text;
  if (replyTo) payload.replyTo = replyTo;
  const options = {};
  if (idempotencyKey) options.idempotencyKey = idempotencyKey;
  try {
    return await resend.emails.send(payload, options);
  } catch (err) {
    return { data: null, error: err };
  }
}