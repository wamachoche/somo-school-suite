// Pure business rules. No React, no browser APIs, so the tests can run in Node.

export const ROLES = ['admin', 'teacher', 'student', 'parent'];

// Who may open which part of the workspace.
// "manage" covers add, edit and delete actions.
export const PERMISSIONS = {
  overview: ['admin', 'teacher', 'student', 'parent'],
  learners: ['admin', 'teacher'],
  academics: ['admin', 'teacher'],
  reports: ['admin', 'teacher', 'student', 'parent'],
  fees: ['admin', 'parent'],
  timetable: ['admin', 'teacher', 'student', 'parent'],
  analytics: ['admin'],
  people: ['admin', 'teacher', 'student', 'parent'],
};

export function can(role, area) {
  const allowed = PERMISSIONS[area];
  if (!allowed) return false;
  return allowed.includes(role);
}

export function canManage(role) {
  return role === 'admin';
}

// A readable school code from the school name, for example MWZ-0417.
export function makeSchoolCode(name) {
  const clean = String(name || '').replace(/[^A-Za-z ]/g, ' ').trim();
  const initials =
    clean
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 3) || 'SCH';
  let hash = 0;
  for (const char of clean) hash = (hash * 31 + char.charCodeAt(0)) % 10000;
  return `${initials}-${String(hash).padStart(4, '0')}`;
}

// Admission numbers look like SOM/26/007. The next number must be one more
// than the highest number already used, never the length of the list.
const ADM_RE = /^SOM\/(\d{2})\/(\d+)$/;

export function nextAdmissionNumber(learners, year = 26) {
  const highest = learners.reduce((best, learner) => {
    const match = ADM_RE.exec(String(learner?.adm || '').trim());
    if (!match || Number(match[1]) !== year) return best;
    return Math.max(best, Number(match[2]));
  }, 0);
  return `SOM/${year}/${String(highest + 1).padStart(3, '0')}`;
}

// A mark is a whole number from 0 to 100, or empty.
export function validateMark(raw) {
  if (raw === '' || raw === null || raw === undefined) return { ok: true, value: null };
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    return { ok: false, value: null, error: 'Enter a mark as a number from 0 to 100.' };
  }
  if (n < 0 || n > 100) {
    return { ok: false, value: null, error: 'A mark must be between 0 and 100.' };
  }
  return { ok: true, value: n };
}

const fmt = (n) => 'Ksh ' + Math.round(Number(n) || 0).toLocaleString('en-KE');

// Payment checks. Returns an error message, or null when the payment is valid.
export function validatePayment({ amount, balance, ref, existingRefs = [] }) {
  const n = Number(amount);
  if (amount === '' || amount === null || amount === undefined || !Number.isFinite(n)) {
    return 'Enter the amount paid.';
  }
  if (n <= 0) return 'The amount must be more than zero.';
  // Money is stored as whole shillings, so a fraction is a typing mistake.
  if (!Number.isInteger(n)) return 'The amount must be whole shillings.';
  if (!Number.isFinite(Number(balance))) return 'This invoice has no balance to pay.';
  if (n > Number(balance)) {
    return `The amount is more than the balance of ${fmt(balance)}.`;
  }
  const clean = String(ref ?? '').trim().toUpperCase();
  if (clean) {
    const used = existingRefs
      .map((r) => String(r ?? '').trim().toUpperCase())
      .filter(Boolean);
    if (used.includes(clean)) {
      return 'That receipt number is already recorded. Check the reference.';
    }
  }
  return null;
}

// The school term string is "Term 2 · 2026". Pages use the plain term.
export function activeTerm(schoolTerm) {
  const match = /Term\s*([123])/i.exec(String(schoolTerm || ''));
  return match ? `Term ${match[1]}` : 'Term 2';
}

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function paginate(rows, page, size = 10) {
  const safeSize = Math.max(1, Number(size) || 10);
  const pages = Math.max(1, Math.ceil(rows.length / safeSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), pages);
  const start = (safePage - 1) * safeSize;
  return {
    rows: rows.slice(start, start + safeSize),
    page: safePage,
    pages,
    total: rows.length,
  };
}
