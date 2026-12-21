const env = (process.env.AT_ENV || 'sandbox').toLowerCase();
const base = env === 'production' ? 'https://api.africastalking.com' : 'https://api.sandbox.africastalking.com';

export function isSmsConfigured() {
  return Boolean(process.env.AT_USERNAME && process.env.AT_API_KEY);
}

export async function sendSms({ to, message, from }) {
  if (!isSmsConfigured()) throw new Error('SMS is not configured.');
  const recipients = Array.isArray(to) ? to.join(',') : to;
  const params = new URLSearchParams();
  params.append('username', process.env.AT_USERNAME);
  params.append('to', recipients);
  params.append('message', message);
  if (from) params.append('from', from);
  const res = await fetch(`${base}/version1/messaging`, {
    method: 'POST',
    headers: {
      apiKey: process.env.AT_API_KEY,
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.SMSMessageData?.Message || `SMS failed: ${res.status}`);
  return data;
}