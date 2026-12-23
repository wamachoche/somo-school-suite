// Small, pure safety checks shared by the sensitive routes: roles, file keys,
// phone numbers, AI messages, M-Pesa callbacks. No database and no HTTP here,
// so every rule can be tested on its own.
import { timingSafeEqual } from 'node:crypto';
import { AppError } from './errors.js';

const deny = (status, code, message) => {
  throw new AppError(status, code, message);
};

// ---------- roles ----------

const MANAGER_ROLES = ['super_admin', 'school_admin', 'admin'];

// A school admin may hand out any role except super_admin. A super admin sees
// every school, so only another super admin may grant it.
export function assertCanAssignRole(actorRole, role) {
  if (role === 'super_admin' && actorRole !== 'super_admin') {
    deny(403, 'role_denied', 'Only a super admin can grant the super admin role.');
  }
  return true;
}

// A school admin may not edit, disable or reset a super admin account.
export function assertCanModifyAccount(actorRole, targetRole) {
  if (targetRole === 'super_admin' && actorRole !== 'super_admin') {
    deny(403, 'role_denied', 'Only a super admin can change a super admin account.');
  }
  return true;
}

// True when a change would leave the account without manager rights.
export function removesManager(currentRole, nextRole, nextStatus) {
  if (!MANAGER_ROLES.includes(currentRole)) return false;
  const stillManager = MANAGER_ROLES.includes(nextRole ?? currentRole);
  const stillActive = (nextStatus ?? 'active') === 'active';
  return !(stillManager && stillActive);
}

// Students and parents may read some school data, but never record it or
// trigger messages.
export function assertStaffRole(role, message = 'Only school staff can do this.') {
  if (role === 'student' || role === 'parent') deny(403, 'area_denied', message);
  return true;
}

// ---------- file storage keys ----------

export const STORAGE_AREAS = ['documents', 'resources'];
const KEY_CHARS = /^[A-Za-z0-9._\-() /]+$/;

export function storagePrefix(schoolId, area) {
  return `schools/${schoolId}/${area}/`;
}

// A key must be schools/<this school>/<documents|resources>/<file>. Anything
// else, including path tricks, is refused.
export function safeStorageKey(schoolId, raw) {
  const key = String(raw ?? '').trim();
  if (!key || key.length > 200) deny(400, 'bad_key', 'Enter a valid file name.');
  if (!KEY_CHARS.test(key) || key.includes('..') || key.includes('//') || key.startsWith('/')) {
    deny(400, 'bad_key', 'That file name has characters that are not allowed.');
  }
  const parts = key.split('/');
  if (parts.length < 4 || parts[0] !== 'schools' || parts[1] !== schoolId) {
    deny(404, 'not_found', 'That file is not available to you.');
  }
  const area = parts[2];
  if (!STORAGE_AREAS.includes(area)) {
    deny(404, 'not_found', 'That file is not available to you.');
  }
  if (!parts.slice(3).every((part) => part && part !== '.')) {
    deny(400, 'bad_key', 'Enter a valid file name.');
  }
  return { key, area };
}

// Documents hold records about learners and staff. Resources are learning
// material that learners and parents may read.
export function storageAccess(role, area) {
  const manager = MANAGER_ROLES.includes(role);
  if (area === 'documents') {
    return {
      read: manager || ['head_teacher', 'deputy_principal', 'registrar'].includes(role),
      write: manager || ['head_teacher', 'deputy_principal', 'registrar'].includes(role),
    };
  }
  if (area === 'resources') {
    return {
      read: true,
      write: manager || ['head_teacher', 'deputy_principal', 'teacher'].includes(role),
    };
  }
  return { read: false, write: false };
}

const UPLOAD_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export function safeContentType(raw) {
  const type = String(raw || '').split(';')[0].trim().toLowerCase();
  if (!UPLOAD_TYPES.has(type)) {
    deny(415, 'bad_file_type', 'That file type is not allowed. Use PDF, an image, text, Word, Excel or PowerPoint.');
  }
  return type;
}

// ---------- phone numbers ----------

// Returns 2547XXXXXXXX (or 2541XXXXXXXX), or null when the number is not a
// Kenyan mobile number.
export function normalizeKenyanPhone(raw) {
  const digits = String(raw ?? '').replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return null;
  let national = null;
  if (/^254[17]\d{8}$/.test(digits)) national = digits.slice(3);
  else if (/^0[17]\d{8}$/.test(digits)) national = digits.slice(1);
  else if (/^[17]\d{8}$/.test(digits)) national = digits;
  return national ? `254${national}` : null;
}

// ---------- text ----------

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---------- AI chat ----------

export const AI_MAX_MESSAGES = 20;
export const AI_MAX_CHARS = 2000;

// Only user and assistant turns may come from the browser. A caller must not
// be able to send its own system message.
export function cleanAiMessages(list) {
  if (!Array.isArray(list) || !list.length) deny(400, 'bad_request', 'Enter a message.');
  const out = [];
  for (const item of list.slice(-AI_MAX_MESSAGES)) {
    const role = item?.role;
    if (role !== 'user' && role !== 'assistant') {
      deny(400, 'bad_request', 'A message must come from the user or the assistant.');
    }
    const content = String(item?.content ?? '').trim();
    if (!content) continue;
    if (content.length > AI_MAX_CHARS) {
      deny(400, 'bad_request', `A message can have at most ${AI_MAX_CHARS} characters.`);
    }
    out.push({ role, content });
  }
  if (!out.length || out[out.length - 1].role !== 'user') {
    deny(400, 'bad_request', 'Enter a message.');
  }
  return out;
}

// ---------- M-Pesa ----------

export const MPESA_MAX_AMOUNT = 150000;

export function secretMatches(given, expected) {
  const a = Buffer.from(String(given ?? ''));
  const b = Buffer.from(String(expected ?? ''));
  if (!b.length || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// Pulls the fields we trust out of a Daraja STK callback. Returns null when
// the body is not a callback at all.
export function parseStkCallback(body) {
  const stk = body?.Body?.stkCallback;
  if (!stk || typeof stk !== 'object') return null;
  const checkoutId = String(stk.CheckoutRequestID || '').slice(0, 100);
  if (!checkoutId) return null;
  const items = Array.isArray(stk.CallbackMetadata?.Item) ? stk.CallbackMetadata.Item : [];
  const pick = (name) => items.find((item) => item?.Name === name)?.Value;
  const amount = Number(pick('Amount'));
  const receipt = pick('MpesaReceiptNumber');
  return {
    checkoutId,
    resultCode: Number(stk.ResultCode),
    resultDesc: String(stk.ResultDesc || '').slice(0, 200),
    receipt: receipt ? String(receipt).slice(0, 40) : null,
    amount: Number.isFinite(amount) ? amount : null,
  };
}

// The callback claims a payment. It is only accepted when it reports success,
// names a receipt and the amount matches what we asked for.
export function callbackClaimsPayment(parsed, expectedAmount) {
  if (!parsed || parsed.resultCode !== 0 || !parsed.receipt) return false;
  if (parsed.amount === null) return false;
  return Math.round(parsed.amount) === Math.round(Number(expectedAmount));
}
