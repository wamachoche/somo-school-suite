// Row-level ownership checks for the API.
//
// Pure functions: no database, no HTTP, no clock. The API loads the user, the
// row and the user's links, then calls one of these checks. A check returns
// true or throws AccessError, which the API turns into a status and a message.
//
// The area rules come from src/lib/rules.js. This file adds the row checks:
//
//   role     | learner rows                     | marks                    | fees
//   ---------|----------------------------------|--------------------------|------------------
//   admin    | all rows in the school, read+write| read+write all           | read+write
//   teacher  | rows in assigned classes (read)   | own class+subject scope  | no
//   learner  | own row only (read)               | own marks (read)         | no
//   parent   | linked children only (read)       | linked children (read)   | linked children
//
// Rules that keep hidden rows hidden:
//   401  not signed in, or the session has no valid role or school
//   403  the role may not use this area, or this part of the record
//   404  the row is in another school, or is not linked to this user
//
// A 404 is used for rows the user may not see. A 403 would confirm that the row
// exists in the school.
//
// What the API must pass in:
//   user  { id, role, schoolId }
//   row   a record with schoolId, plus id and classId for learners
//   ctx   { classIds: [...], learnerIds: [...], marks: [{ classId, subject }] }
//         classIds    classes a teacher is assigned to
//         learnerIds  learners a parent or learner account may see
//         marks       teacher scope; subject '*' covers every subject in a class
//         A teacher with no marks link gets 403 on mark writes. A missing ctx
//         gives 404, never access.

import { ROLES, can, canManage } from '../src/lib/rules.js';

const HIDDEN = 'That record is not available to you.';
const SESSION = 'Sign in again to continue.';

export class AccessError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AccessError';
    this.status = status;
    this.code = code;
  }
}

function deny(status, code, message) {
  throw new AccessError(status, code, message);
}

// ---------- session and area ----------

export function assertSignedIn(user) {
  if (!user || typeof user !== 'object') deny(401, 'not_signed_in', SESSION);
  if (!ROLES.includes(user.role)) deny(401, 'bad_session', SESSION);
  // Every check needs an actor id, so the audit log can name the user.
  if (!user.id) deny(401, 'bad_session', SESSION);
  if (!user.schoolId) deny(401, 'bad_session', SESSION);
  return true;
}

// Use this for the page-level check, for example 'learners' or 'fees'.
export function assertArea(user, area) {
  assertSignedIn(user);
  if (!can(user.role, area) && !(Array.isArray(user.extraAreas) && user.extraAreas.includes(area))) {
    deny(403, 'area_denied', `Your role cannot open the ${area} area.`);
  }
  return true;
}

function ownSchool(user, row) {
  return Boolean(row) && typeof row === 'object' && row.schoolId === user.schoolId;
}

// Use this for row types that have no ownership beyond the school, such as
// classes, terms, subjects and staff.
export function assertSameSchool(user, row) {
  assertSignedIn(user);
  if (!ownSchool(user, row)) deny(404, 'not_found', HIDDEN);
  return true;
}

function learnerRow(user, learner) {
  if (!ownSchool(user, learner)) deny(404, 'not_found', HIDDEN);
}

// ---------- learners ----------

export function assertLearnerRead(user, learner, ctx = {}) {
  assertSignedIn(user);
  learnerRow(user, learner);
  const links = ctx && typeof ctx === 'object' ? ctx : {};

  if (canManage(user.role)) return true;

  if (user.role === 'teacher') {
    const classes = Array.isArray(links.classIds) ? links.classIds : [];
    if (!classes.includes(learner.classId)) deny(404, 'not_found', HIDDEN);
    return true;
  }

  if (user.role === 'parent' || user.role === 'student') {
    const ids = Array.isArray(links.learnerIds) ? links.learnerIds : [];
    if (!ids.includes(learner.id)) deny(404, 'not_found', HIDDEN);
    return true;
  }

  deny(403, 'area_denied', 'Your role cannot view learner records.');
}

// Only a school admin changes a learner record. A teacher enters marks only.
export function assertLearnerWrite(user, learner) {
  assertSignedIn(user);
  learnerRow(user, learner);
  if (!canManage(user.role)) {
    deny(403, 'area_denied', 'Only a school admin can change learner records.');
  }
  return true;
}

// A new learner has no row yet, so check the role and the school only.
export function assertLearnerCreate(user, schoolId) {
  assertSignedIn(user);
  if (schoolId !== user.schoolId) deny(404, 'not_found', HIDDEN);
  if (!canManage(user.role)) {
    deny(403, 'area_denied', 'Only a school admin can add learners.');
  }
  return true;
}

// ---------- marks ----------

// A mark row needs learnerId, classId, subject and schoolId. The API joins the
// learner to get classId, so the check does not trust a class from the request.
export function assertMarkRead(user, mark, ctx = {}) {
  assertSignedIn(user);
  const learner = { id: mark?.learnerId, classId: mark?.classId, schoolId: mark?.schoolId };
  return assertLearnerRead(user, learner, ctx);
}

function teacherTeaches(ctx, classId, subject) {
  const scope = Array.isArray(ctx?.marks) ? ctx.marks : [];
  return scope.some(
    (link) =>
      link &&
      link.classId === classId &&
      (link.subject === '*' || link.subject === subject)
  );
}

export function assertMarkWrite(user, mark, ctx = {}) {
  assertSignedIn(user);
  const classId = mark?.classId;
  const subject = mark?.subject;

  // The learner must be visible first. This also covers the school and the class.
  assertMarkRead(user, mark, ctx);

  if (canManage(user.role)) return true;

  if (user.role !== 'teacher') {
    deny(403, 'area_denied', 'Only a teacher or the school admin can enter marks.');
  }
  if (!teacherTeaches(ctx, classId, subject)) {
    deny(403, 'subject_denied', 'You do not teach this learning area in this class.');
  }
  return true;
}

// ---------- fees ----------

export function assertInvoiceRead(user, invoice, ctx = {}) {
  assertSignedIn(user);
  if (!can(user.role, 'fees')) deny(403, 'area_denied', 'Your role cannot view fees.');
  const learner = {
    id: invoice?.learnerId,
    classId: invoice?.classId,
    schoolId: invoice?.schoolId,
  };
  return assertLearnerRead(user, learner, ctx);
}

// Recording a payment changes money, so it is admin only.
export function assertPaymentWrite(user, invoice) {
  assertSignedIn(user);
  if (!ownSchool(user, invoice)) deny(404, 'not_found', HIDDEN);
  if (!canManage(user.role)) {
    deny(403, 'area_denied', 'Only a school admin can record a payment.');
  }
  return true;
}

export function assertInvoiceWrite(user, invoice) {
  assertSignedIn(user);
  if (!ownSchool(user, invoice)) deny(404, 'not_found', HIDDEN);
  if (!canManage(user.role)) {
    deny(403, 'area_denied', 'Only a school admin can change an invoice.');
  }
  return true;
}

// ---------- announcements ----------

// The audience field decides who sees a notice. A name that is not in this
// table is shown to the admin only, so a new value never leaks by default.
const AUDIENCES = {
  admin: ['All', 'Learners & Parents', 'Parents', 'Teachers'],
  teacher: ['All', 'Learners & Parents', 'Teachers'],
  student: ['All', 'Learners & Parents'],
  parent: ['All', 'Learners & Parents', 'Parents'],
};

export function assertAnnouncementRead(user, announcement) {
  assertSignedIn(user);
  if (!ownSchool(user, announcement)) deny(404, 'not_found', HIDDEN);
  const allowed = AUDIENCES[user.role] || [];
  if (!allowed.includes(announcement.audience)) deny(404, 'not_found', HIDDEN);
  return true;
}

export function assertAnnouncementWrite(user, announcement) {
  assertSignedIn(user);
  if (!ownSchool(user, announcement)) deny(404, 'not_found', HIDDEN);
  if (!canManage(user.role)) {
    deny(403, 'area_denied', 'Only a school admin can post a notice.');
  }
  return true;
}

// ---------- audit log ----------

// The audit log holds every user's history, so only the admin may read it.
export function assertAuditLogRead(user) {
  assertSignedIn(user);
  if (!canManage(user.role)) {
    deny(403, 'area_denied', 'Only a school admin can read the audit log.');
  }
  return true;
}
