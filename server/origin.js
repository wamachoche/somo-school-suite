// Where a request came from, and what shape its body must have.
import { AppError } from './errors.js';

export const allowedOrigins = () =>
  (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return '';
  }
}

// A write must come from the school's own site. The CSRF token is the main
// check. Origin and Referer are a second lock.
export function checkOrigin(request) {
  const allowed = allowedOrigins();
  const origin = request.headers.origin;
  const referer = request.headers.referer ? originOf(request.headers.referer) : '';

  const check = (value) => {
    if (!value) return;
    if (allowed.length) {
      if (!allowed.includes(value)) {
        throw new AppError(403, 'origin', 'That request came from another site.');
      }
      return;
    }
    if (originOf(`http://${request.headers.host}`) === value) return;
    throw new AppError(403, 'origin', 'That request came from another site.');
  };

  check(origin);
  // Some browsers drop Origin on same-site writes but keep Referer.
  if (!origin && referer) check(referer);
}

// Writes carry JSON only. A form-encoded or text body cannot slip past.
export function requireJson(request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  // A write with no body, such as logout or a delete, has nothing to parse.
  const hasBody =
    Number(request.headers['content-length'] || 0) > 0 || Boolean(request.headers['transfer-encoding']);
  if (!hasBody) return;
  const type = String(request.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) {
    throw new AppError(415, 'bad_content_type', 'Send the request as JSON.');
  }
}
