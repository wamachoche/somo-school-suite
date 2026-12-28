// Pure business rules. No React, no browser APIs, so the tests can run in Node.

// The roles a school account can hold. 'admin' is the school administrator.
// The extra roles come from the Somo School Suite role list. Keep the four
// original names so old accounts and tests still work.
export const ROLES = [
  'super_admin',
  'school_admin',
  'admin',
  'head_teacher',
  'deputy_principal',
  'teacher',
  'accountant',
  'registrar',
  'librarian',
  'support_staff',
  'parent',
  'student',
];

// Roles that may manage (add/edit/delete) records in a school.
export function isManager(role) {
  return role === 'super_admin' || role === 'school_admin' || role === 'admin';
}

// Who may open which part of the workspace.
// "manage" covers add, edit and delete actions.
// Area access per role. 'admin' is kept as an alias for the school admin.
const MANAGERS = ['super_admin', 'school_admin', 'admin'];
const LEADERS = ['head_teacher', 'deputy_principal'];
const ALL_STAFF = [...MANAGERS, ...LEADERS, 'teacher', 'accountant', 'registrar', 'librarian', 'support_staff'];

export const PERMISSIONS = {
  overview: [...ALL_STAFF, 'student', 'parent'],
  learners: [...MANAGERS, ...LEADERS, 'teacher', 'registrar'],
  academics: [...MANAGERS, ...LEADERS, 'teacher', 'registrar'],
  reports: [...ALL_STAFF, 'student', 'parent'],
  fees: [...MANAGERS, 'accountant', 'parent'],
  timetable: [...ALL_STAFF, 'student', 'parent'],
  analytics: [...MANAGERS, ...LEADERS, 'accountant'],
  people: [...ALL_STAFF, 'student', 'parent'],
  attendance: [...MANAGERS, ...LEADERS, 'teacher', 'registrar', 'support_staff', 'student', 'parent'],
  staff: [...MANAGERS, ...LEADERS, 'registrar'],
  audit: MANAGERS,
  settings: MANAGERS,
  // Future modules (keys reserved; pages added later).
  library: [...MANAGERS, 'librarian', 'teacher', 'student'],
  inventory: MANAGERS,
  transport: [...MANAGERS, 'support_staff', 'parent', 'student'],
  boarding: [...MANAGERS, 'support_staff', 'parent', 'student'],
  meals: [...MANAGERS, 'support_staff', 'parent', 'student'],
  medical: [...MANAGERS, ...LEADERS],
  discipline: [...MANAGERS, ...LEADERS, 'teacher'],
  homework: [...MANAGERS, ...LEADERS, 'teacher', 'student', 'parent'],
  resources: [...MANAGERS, ...LEADERS, 'teacher', 'student', 'parent'],
  events: [...ALL_STAFF, 'student', 'parent'],
  documents: [...MANAGERS, ...LEADERS, 'registrar'],
  alumni: MANAGERS,
  access: ALL_STAFF,
  console: ['super_admin'],
  payments: [...MANAGERS, 'accountant'],
  sms: MANAGERS,
};

// The sidebar each role sees: only what that person needs for their work.
// A menu entry also needs the role to be allowed into its area (see PERMISSIONS),
// so a link never leads to a "no access" page.
const EVERYTHING = [
  'overview', 'learners', 'academics', 'reports', 'fees', 'timetable', 'analytics', 'notices',
  'staff', 'attendance', 'users', 'assistant', 'files', 'library', 'inventory', 'transport',
  'boarding', 'meals', 'medical', 'discipline', 'payments', 'sms', 'access',
];
export const ROLE_MENU = {
  super_admin: [...EVERYTHING, 'console'],
  school_admin: EVERYTHING,
  admin: EVERYTHING,
  head_teacher: ['overview', 'learners', 'academics', 'reports', 'timetable', 'analytics', 'attendance', 'staff', 'notices', 'discipline', 'medical', 'assistant', 'access'],
  deputy_principal: ['overview', 'learners', 'academics', 'reports', 'timetable', 'analytics', 'attendance', 'staff', 'notices', 'discipline', 'medical', 'assistant', 'access'],
  teacher: ['overview', 'learners', 'academics', 'reports', 'timetable', 'attendance', 'notices', 'library', 'discipline', 'assistant', 'access'],
  accountant: ['overview', 'fees', 'payments', 'analytics', 'notices', 'access'],
  registrar: ['overview', 'learners', 'academics', 'reports', 'timetable', 'attendance', 'staff', 'notices', 'access'],
  librarian: ['overview', 'library', 'timetable', 'notices', 'access'],
  support_staff: ['overview', 'attendance', 'timetable', 'transport', 'boarding', 'meals', 'notices', 'access'],
  parent: ['overview', 'reports', 'fees', 'attendance', 'timetable', 'notices', 'transport', 'meals'],
  student: ['overview', 'reports', 'timetable', 'attendance', 'notices', 'library', 'meals'],
};

// Pages a person can ask for on top of their role. Read-only: adding, changing and
// removing records stays with the school admin.
export const REQUESTABLE_AREAS = {
  library: 'Library',
  inventory: 'Inventory',
  transport: 'Transport',
  boarding: 'Boarding',
  meals: 'Meals',
  medical: 'Medical',
  discipline: 'Discipline',
  staff: 'Staff records',
};

// Who may decide a request: school admins for everyone; a head teacher or
// deputy for the staff under them, and only for pages they can open themselves.
const DOWNLINE = ['teacher', 'librarian', 'support_staff', 'registrar', 'accountant'];
export function canDecideAccess(actorRole, targetRole, area) {
  if (isManager(actorRole)) return targetRole !== 'super_admin' || actorRole === 'super_admin';
  if (actorRole === 'head_teacher' || actorRole === 'deputy_principal') {
    return DOWNLINE.includes(targetRole) && can(actorRole, area);
  }
  return false;
}

export function menuAllows(role, key, area) {
  return (ROLE_MENU[role] || []).includes(key) && can(role, area);
}

export function can(role, area) {
  const allowed = PERMISSIONS[area];
  if (!allowed) return false;
  return allowed.includes(role);
}

export function canManage(role) {
  return isManager(role);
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

// Admission numbers look like SOM/26/007: a school prefix, the two-digit year
// and a running number. The next number is one more than the highest number
// already used for that prefix and year, never the length of the list.
export const DEFAULT_ADM_PREFIX = 'SOM';

// A prefix is 2 to 6 capital letters or digits and starts with a letter.
// Returns the cleaned prefix, or null when it is not allowed.
export function cleanAdmPrefix(raw) {
  const value = String(raw ?? '').trim().toUpperCase();
  return /^[A-Z][A-Z0-9]{1,5}$/.test(value) ? value : null;
}

export function nextAdmissionNumber(learners, year = 26, prefix = DEFAULT_ADM_PREFIX) {
  const safe = cleanAdmPrefix(prefix) || DEFAULT_ADM_PREFIX;
  const re = new RegExp(`^${safe}/(\\d{2})/(\\d+)$`);
  const highest = learners.reduce((best, learner) => {
    const match = re.exec(String(learner?.adm || '').trim());
    if (!match || Number(match[1]) !== year) return best;
    return Math.max(best, Number(match[2]));
  }, 0);
  return `${safe}/${year}/${String(highest + 1).padStart(3, '0')}`;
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
