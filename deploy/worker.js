// Static worker for the Somo site.
// Serves the built SPA and adds strict security headers to every response.

const SECURITY_HEADERS = {
  // Only load our own script and styles. Inline style attributes come from React.
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'self' https:",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join('; '),
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

const ASSET_CACHE = 'public, max-age=31536000, immutable';
const HTML_CACHE = 'no-cache, must-revalidate';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // The site only reads. Block everything else.
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD', ...SECURITY_HEADERS },
      });
    }

    // Stop path tricks early.
    if (url.pathname.includes('..') || url.pathname.includes('%2e%2e')) {
      return new Response('Bad request', { status: 400, headers: SECURITY_HEADERS });
    }

    let res = await env.ASSETS.fetch(request);

    // Unknown page routes fall back to index.html so the SPA can route.
    if (res.status === 404 && !url.pathname.includes('.')) {
      res = await env.ASSETS.fetch(new Request(new URL('/', url), request));
    }

    const headers = new Headers(res.headers);
    Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));

    const isHashedAsset = url.pathname.startsWith('/assets/');
    const isHtml = (res.headers.get('content-type') || '').includes('text/html');
    headers.set('Cache-Control', isHashedAsset ? ASSET_CACHE : isHtml ? HTML_CACHE : 'public, max-age=3600');

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  },
};
