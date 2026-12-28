import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, ROLE_MENU, PERMISSIONS, menuAllows, can } from '../src/lib/rules.js';

const AREA = {
  overview: 'overview', learners: 'learners', academics: 'academics', reports: 'reports', fees: 'fees', timetable: 'timetable',
  analytics: 'analytics', notices: 'people', staff: 'staff', attendance: 'attendance', users: 'settings', assistant: 'overview',
  files: 'settings', library: 'library', inventory: 'inventory', transport: 'transport', boarding: 'boarding', meals: 'meals',
  medical: 'medical', discipline: 'discipline', console: 'console', payments: 'payments', sms: 'sms', access: 'access',
};
const menu = (role) => Object.keys(AREA).filter((k) => menuAllows(role, k, AREA[k]));

test('every role has a menu and never a link it cannot open', () => {
  for (const role of ROLES) {
    assert.ok(ROLE_MENU[role], `${role} has no menu`);
    for (const key of ROLE_MENU[role]) {
      assert.ok(AREA[key], `${key} is not a known page`);
    }
    for (const key of menu(role)) assert.ok(can(role, AREA[key]));
  }
});

test('a parent sees only parent things', () => {
  assert.deepEqual(menu('parent'), ['overview', 'reports', 'fees', 'timetable', 'notices', 'attendance', 'transport', 'meals'].sort((a, b) => Object.keys(AREA).indexOf(a) - Object.keys(AREA).indexOf(b)));
  for (const hidden of ['learners', 'academics', 'analytics', 'staff', 'users', 'files', 'medical', 'discipline', 'payments', 'sms', 'console', 'inventory', 'boarding']) {
    assert.ok(!menu('parent').includes(hidden), `parent should not see ${hidden}`);
  }
});

test('staff roles get what their job needs', () => {
  assert.ok(menu('accountant').includes('payments') && menu('accountant').includes('fees'));
  assert.ok(!menu('accountant').includes('learners'));
  assert.ok(menu('librarian').includes('library') && !menu('librarian').includes('fees'));
  assert.ok(menu('teacher').includes('academics') && !menu('teacher').includes('users'));
  assert.ok(menu('head_teacher').includes('analytics'));
  assert.ok(menu('school_admin').includes('users') && !menu('school_admin').includes('console'));
  assert.ok(menu('super_admin').includes('console'));
});

test('payments and the console are closed to parents by address too', () => {
  assert.equal(can('parent', 'payments'), false);
  assert.equal(can('parent', 'console'), false);
  assert.equal(can('school_admin', 'console'), false);
});
