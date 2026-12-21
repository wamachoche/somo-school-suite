// Cloudflare Workers AI.
//
// Runs open-source models on Cloudflare's edge. The account id and API token
// come from the host environment (CF_ACCOUNT_ID, CF_API_TOKEN). The model can
// be overridden with CF_AI_MODEL.
const DEFAULT_MODEL = '@cf/meta/llama-3.1-8b-instruct';

function config() {
  return {
    accountId: process.env.CF_ACCOUNT_ID || '',
    token: process.env.CF_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN || '',
    model: process.env.CF_AI_MODEL || DEFAULT_MODEL,
  };
}

export function isCloudflareConfigured() {
  const c = config();
  return Boolean(c.accountId && c.token);
}

export function getCloudflareModel() {
  return config().model;
}

// Send a chat request. Returns { reply, error }. Never throws.
export async function chat(messages) {
  const c = config();
  if (!c.accountId || !c.token) {
    return { reply: null, error: new Error('Cloudflare is not configured. Set CF_ACCOUNT_ID and CF_API_TOKEN.') };
  }
  const list = Array.isArray(messages) ? messages : [];
  const cleaned = list
    .filter((m) => m && (m.role === 'system' || m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({ role: m.role, content: String(m.content || '') }));
  if (!cleaned.length) {
    return { reply: null, error: new Error('No messages to send.') };
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(c.accountId)}/ai/run/${c.model}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${c.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messages: cleaned }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      const msg = (data?.errors && data.errors[0]?.message) || `Cloudflare request failed (${res.status}).`;
      return { reply: null, error: new Error(msg) };
    }
    const reply = data?.result?.response ?? data?.result?.result ?? '';
    return { reply: String(reply || ''), error: null };
  } catch (err) {
    return { reply: null, error: err };
  }
}