// Tests for server/access.js. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AccessError,
  assertSignedIn,
  assertArea,
  assertSameSchool,
  assertLearnerRead,
  assertLearnerWrite,
  assertLearnerCreate,
  assertMarkRead,
  assertMarkWrite,
  assertInvoiceRead,
  assertInvoiceWrite,
  assertPaymentWrite,
  assertAnnouncementRead,
  assertAnnouncementWrite,
  assertAuditLogRead,
} from '../server/access.js';
import { PERMISSIONS, ROLES, can } from '../src/lib/rules.js';

const SCHOOL = 'sch-1';

const admin = { id: 'u-admin', role: 'admin', schoolId: SCHOOL };
const teacher = { id: 'u-teacher', role: 'teacher', schoolId: SCHOOL };
const parent = { id: 'u-parent', role: 'parent', schoolId: SCHOOL };
const student = { id: 'u-student', role: 'student', schoolId: SCHOOL };

const learnerG7 = { id: 'l1', classId: 'g7', schoolId: SCHOOL };
const learnerG8 = { id: 'l2', classId: 'g8', schoolId: SCHOOL };
const otherSchoolLearner = { id: 'x1', classId: 'g7', schoolId: 'sch-2' };

const teacherCtx = {
  classIds: ['g7'],
  learnerIds: [],
  marks: [{ classId: 'g7', subject: 'English' }],
};
const parentCtx = { classIds: [], learnerIds: ['l1'], marks: [] };
const studentCtx = { classIds: [], learnerIds: ['l1'], marks: [] };

const markG7English = { learnerId: 'l1', classId: 'g7', subject: 'English', schoolId: SCHOOL };
const invoiceL1 = { id: 'inv-l1', learnerId: 'l1', classId: 'g7', schoolId: SCHOOL };

const is = (status, code) => (err) => {
  assert.ok(err instanceof AccessError, 'expected AccessError');
  assert.equal(err.status, status);
  if (code) assert.equal(err.code, code);
  assert.equal(typeof err.message, 'string');
  assert.ok(err.message.length > 0);
  return true;
};
const allows = (fn) => assert.equal(fn(), true);

// ---------- session ----------

test('a missing or broken session is 401', () => {
  assert.throws(() => assertSignedIn(null), is(401, 'not_signed_in'));
  assert.throws(() => assertSignedIn(undefined), is(401, 'not_signed_in'));
  assert.throws(() => assertSignedIn({ role: 'admin', schoolId: SCHOOL }), is(401, 'bad_session'));
  assert.throws(
    () => assertSignedIn({ role: 'principal', schoolId: SCHOOL }),
    is(401, 'bad_session'),
    'unknown role'
  );
  assert.throws(() => assertSignedIn({ role: 'admin' }), is(401, 'bad_session'), 'no school');
  allows(() => assertSignedIn(admin));
});

// ---------- area rules come from src/lib/rules.js ----------

test('area checks match PERMISSIONS for every role', () => {
  const users = { admin, teacher, parent, student };
  for (const role of ROLES) {
    if (!users[role]) users[role] = { id: `u-${role}`, role, schoolId: SCHOOL };
  }
  for (const role of ROLES) {
    for (const [area, allowed] of Object.entries(PERMISSIONS)) {
      const user = users[role];
      if (allowed.includes(role)) {
        allows(() => assertArea(user, area));
      } else {
        assert.throws(() => assertArea(user, area), is(403, 'area_denied'), `${role} ${area}`);
      }
      assert.equal(allowed.includes(role), can(role, area), 'same rule as can()');
    }
  }
  assert.throws(() => assertArea(admin, 'payroll'), is(403, 'area_denied'), 'unknown area');
});

test('a role cannot use an area it is not in, even with the right school', () => {
  assert.throws(() => assertArea(teacher, 'fees'), is(403));
  assert.throws(() => assertArea(teacher, 'analytics'), is(403));
  assert.throws(() => assertArea(parent, 'academics'), is(403));
  assert.throws(() => assertArea(student, 'learners'), is(403));
  allows(() => assertArea(parent, 'fees'));
  allows(() => assertArea(teacher, 'learners'));
});

// ---------- learners ----------

test('admin reads and writes any learner in the school, and no other school', () => {
  allows(() => assertLearnerRead(admin, learnerG7));
  allows(() => assertLearnerRead(admin, learnerG8));
  allows(() => assertLearnerWrite(admin, learnerG8));
  allows(() => assertLearnerCreate(admin, SCHOOL));
  assert.throws(() => assertLearnerRead(admin, otherSchoolLearner), is(404, 'not_found'));
  assert.throws(() => assertLearnerWrite(admin, otherSchoolLearner), is(404, 'not_found'));
  assert.throws(() => assertLearnerCreate(admin, 'sch-2'), is(404, 'not_found'));
  assert.throws(() => assertLearnerRead(admin, null), is(404, 'not_found'));
});

test('teacher reads learners in assigned classes only', () => {
  allows(() => assertLearnerRead(teacher, learnerG7, teacherCtx));
  assert.throws(() => assertLearnerRead(teacher, learnerG8, teacherCtx), is(404, 'not_found'));
  assert.throws(() => assertLearnerRead(teacher, learnerG7), is(404, 'not_found'), 'no ctx');
  assert.throws(() => assertLearnerRead(teacher, learnerG7, { classIds: [] }), is(404));
  assert.throws(
    () => assertLearnerRead(teacher, otherSchoolLearner, teacherCtx),
    is(404),
    'other school'
  );
});

test('a teacher cannot change a learner record', () => {
  assert.throws(() => assertLearnerWrite(teacher, learnerG7), is(403, 'area_denied'));
  assert.throws(() => assertLearnerCreate(teacher, SCHOOL), is(403, 'area_denied'));
});

test('parent and learner read only linked learners', () => {
  allows(() => assertLearnerRead(parent, learnerG7, parentCtx));
  allows(() => assertLearnerRead(student, learnerG7, studentCtx));
  assert.throws(() => assertLearnerRead(parent, learnerG8, parentCtx), is(404, 'not_found'));
  assert.throws(() => assertLearnerRead(student, learnerG8, studentCtx), is(404, 'not_found'));
  assert.throws(() => assertLearnerRead(parent, learnerG7), is(404), 'no ctx');
  assert.throws(() => assertLearnerRead(parent, otherSchoolLearner, parentCtx), is(404));
});

test('a parent may have more than one child', () => {
  const twoChildren = { classIds: [], learnerIds: ['l1', 'l2'], marks: [] };
  allows(() => assertLearnerRead(parent, learnerG7, twoChildren));
  allows(() => assertLearnerRead(parent, learnerG8, twoChildren));
  assert.throws(() => assertLearnerRead(parent, { id: 'l3', classId: 'g7', schoolId: SCHOOL }, twoChildren), is(404));
});

test('parent and learner cannot write any learner record', () => {
  for (const user of [parent, student]) {
    assert.throws(() => assertLearnerWrite(user, learnerG7), is(403));
    assert.throws(() => assertLearnerCreate(user, SCHOOL), is(403));
  }
});

// ---------- marks ----------

test('reading a mark follows the learner rule', () => {
  allows(() => assertMarkRead(admin, markG7English));
  allows(() => assertMarkRead(teacher, markG7English, teacherCtx));
  allows(() => assertMarkRead(parent, markG7English, parentCtx));
  allows(() => assertMarkRead(student, markG7English, studentCtx));
  assert.throws(() => assertMarkRead(teacher, { ...markG7English, classId: 'g8' }, teacherCtx), is(404));
  assert.throws(() => assertMarkRead(parent, { ...markG7English, learnerId: 'l2' }, parentCtx), is(404));
});

test('teacher writes a mark for the assigned class and subject only', () => {
  allows(() => assertMarkWrite(teacher, markG7English, teacherCtx));
  assert.throws(
    () => assertMarkWrite(teacher, { ...markG7English, subject: 'Mathematics' }, teacherCtx),
    is(403, 'subject_denied')
  );
  assert.throws(
    () => assertMarkWrite(teacher, markG7English, { classIds: ['g7'], marks: [] }),
    is(403, 'subject_denied'),
    'no subject scope'
  );
  assert.throws(
    () => assertMarkWrite(teacher, markG7English, { classIds: ['g8'], marks: teacherCtx.marks }),
    is(404, 'not_found'),
    'learner is in another class'
  );
});

test('a class-wide scope with * covers every subject in that class', () => {
  const classTeacher = { classIds: ['g7'], marks: [{ classId: 'g7', subject: '*' }] };
  allows(() => assertMarkWrite(teacher, markG7English, classTeacher));
  allows(() => assertMarkWrite(teacher, { ...markG7English, subject: 'Kiswahili' }, classTeacher));
  assert.throws(
    () => assertMarkWrite(teacher, { ...markG7English, classId: 'g8', subject: 'Kiswahili' }, classTeacher),
    is(404)
  );
});

test('admin writes any mark in the school, parent and learner write none', () => {
  allows(() => assertMarkWrite(admin, { ...markG7English, subject: 'Chemistry', classId: 'f4' }));
  assert.throws(() => assertMarkWrite(admin, { ...markG7English, schoolId: 'sch-2' }), is(404));
  for (const user of [parent, student]) {
    const ctx = user === parent ? parentCtx : studentCtx;
    assert.throws(() => assertMarkWrite(user, markG7English, ctx), is(403, 'area_denied'));
  }
});

// ---------- fees ----------

test('fees follow the role and the child link', () => {
  allows(() => assertInvoiceRead(admin, invoiceL1));
  allows(() => assertInvoiceRead(parent, invoiceL1, parentCtx));
  assert.throws(() => assertInvoiceRead(teacher, invoiceL1, teacherCtx), is(403, 'area_denied'));
  assert.throws(() => assertInvoiceRead(student, invoiceL1, studentCtx), is(403, 'area_denied'));
  assert.throws(
    () => assertInvoiceRead(parent, { ...invoiceL1, learnerId: 'l2' }, parentCtx),
    is(404, 'not_found')
  );
  assert.throws(() => assertInvoiceRead(admin, { ...invoiceL1, schoolId: 'sch-2' }), is(404));
});

test('money writes are admin only', () => {
  allows(() => assertPaymentWrite(admin, invoiceL1));
  allows(() => assertInvoiceWrite(admin, invoiceL1));
  for (const user of [teacher, parent, student]) {
    assert.throws(() => assertPaymentWrite(user, invoiceL1), is(403, 'area_denied'));
    assert.throws(() => assertInvoiceWrite(user, invoiceL1), is(403, 'area_denied'));
  }
  assert.throws(() => assertPaymentWrite(admin, { ...invoiceL1, schoolId: 'sch-2' }), is(404));
});

// ---------- announcements ----------

test('the audience field decides who sees a notice', () => {
  const notice = (audience) => ({ id: 'a1', audience, schoolId: SCHOOL });
  allows(() => assertAnnouncementRead(admin, notice('Parents')));
  allows(() => assertAnnouncementRead(admin, notice('All')));
  allows(() => assertAnnouncementRead(parent, notice('Parents')));
  allows(() => assertAnnouncementRead(parent, notice('All')));
  allows(() => assertAnnouncementRead(teacher, notice('Learners & Parents')));
  allows(() => assertAnnouncementRead(student, notice('All')));
  assert.throws(() => assertAnnouncementRead(student, notice('Parents')), is(404));
  assert.throws(() => assertAnnouncementRead(teacher, notice('Parents')), is(404));
  assert.throws(() => assertAnnouncementRead(parent, notice('Staff only')), is(404), 'unknown audience');
  assert.throws(
    () => assertAnnouncementRead(parent, { ...notice('All'), schoolId: 'sch-2' }),
    is(404)
  );
});

test('only an admin posts or deletes a notice', () => {
  const notice = { id: 'a1', audience: 'All', schoolId: SCHOOL };
  allows(() => assertAnnouncementWrite(admin, notice));
  assert.throws(() => assertAnnouncementWrite(teacher, notice), is(403));
  assert.throws(() => assertAnnouncementWrite(parent, { ...notice, schoolId: 'sch-2' }), is(404));
});

// ---------- other rows ----------

test('classes and terms check the school only', () => {
  allows(() => assertSameSchool(teacher, { id: 'c1', schoolId: SCHOOL }));
  assert.throws(() => assertSameSchool(teacher, { id: 'c1', schoolId: 'sch-2' }), is(404));
});

test('only an admin reads the audit log', () => {
  allows(() => assertAuditLogRead(admin));
  for (const user of [teacher, parent, student]) {
    assert.throws(() => assertAuditLogRead(user), is(403));
  }
});

// ---------- error shape ----------

test('a hidden row does not confirm that it exists', () => {
  try {
    assertLearnerRead(parent, learnerG8, parentCtx);
    assert.fail('should have thrown');
  } catch (err) {
    assert.equal(err.status, 404);
    assert.equal(err.code, 'not_found');
    assert.ok(!err.message.includes('l2'), 'message must not name the row');
    assert.ok(!err.message.includes('Grace'), 'message must not name the learner');
  }
});

test('a check with a missing user fails before it reads the row', () => {
  const row = {
    id: 'l1',
    classId: 'g7',
    get schoolId() {
      throw new Error('the row must not be read without a session');
    },
  };
  assert.throws(() => assertLearnerRead(null, row), is(401, 'not_signed_in'));
});
