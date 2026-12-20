// Talk to the Somo API. Cookies carry the session; the CSRF token is read from
// the somo_csrf cookie and sent as x-csrf-token on every write.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

let storedCsrf = '';

export function setCsrfToken(token) {
  storedCsrf = token ? String(token) : '';
}

export function apiUrl(path) {
  return API_BASE + (path.startsWith('/') ? path : '/' + path);
}

function csrfToken() {
  if (storedCsrf) return storedCsrf;
  const match = document.cookie.match(/(?:^|; )somo_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : '';
}

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const options = { method, credentials: 'include', headers: { ...headers } };
  if (body !== undefined) {
    options.headers['content-type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (!['GET', 'HEAD'].includes(method)) {
    const token = csrfToken();
    if (token) options.headers['x-csrf-token'] = token;
  }
  const response = await fetch(apiUrl(path), options);
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    const error = new Error(data?.error?.message || response.statusText);
    error.status = response.status;
    error.code = data?.error?.code;
    throw error;
  }
  return data;
}