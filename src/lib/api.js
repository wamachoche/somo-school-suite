// Talk to the Somo API. Cookies carry the session; the CSRF token is read from
// the somo_csrf cookie and sent as x-csrf-token on every write.
//
// The demo runs in this browser only. setDemoMode(true) makes this module
// refuse every network call, so a demo session can never reach a real school.
// import.meta.env exists under Vite and is empty under plain Node, so the
// demo guard can be tested without a browser.
const ENV = import.meta.env || {};
const API_BASE = (ENV.VITE_API_URL || '').replace(/\/$/, '');

let storedCsrf = '';
let demoMode = false;

export function setCsrfToken(token) {
  storedCsrf = token ? String(token) : '';
}

export function setDemoMode(on) {
  demoMode = Boolean(on);
  if (demoMode) storedCsrf = '';
}

export function isDemoMode() {
  return demoMode;
}

export function apiUrl(path) {
  return API_BASE + (path.startsWith('/') ? path : '/' + path);
}

function csrfToken() {
  if (storedCsrf) return storedCsrf;
  // Same-origin hosting can read the cookie. A cross-origin API cannot, so the
  // token comes from the response body or from /api/auth/csrf.
  const match = document.cookie.match(/(?:^|; )somo_csrf=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : '';
}

// Get a CSRF token before login or register. Safe to call more than once.
export async function ensureCsrf() {
  if (demoMode) {
    const error = new Error('The demo runs in this browser only.');
    error.code = 'demo';
    throw error;
  }
  const existing = csrfToken();
  if (existing) {
    storedCsrf = existing;
    return existing;
  }
  const response = await fetch(apiUrl('/api/auth/csrf'), {
    method: 'GET',
    credentials: 'include',
    headers: { accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error('The server could not start a secure session. Try again.');
  }
  const data = await response.json();
  storedCsrf = data?.csrf ? String(data.csrf) : '';
  return storedCsrf;
}

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  if (demoMode) {
    const error = new Error('The demo runs in this browser only.');
    error.status = 0;
    error.code = 'demo';
    throw error;
  }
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
