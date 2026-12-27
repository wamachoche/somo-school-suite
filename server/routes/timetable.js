import { assertArea } from '../access.js';
import { AppError, bad } from '../errors.js';
import { audit } from '../audit.js';
import { DAYS, PERIODS, isBreak } from '../../src/lib/schedule.js';
import { CLASSES } from '../../src/lib/seed.js';
import { findClashes } from '../clashes.js';

const CLASS_KEY = /^[a-z0-9-]{1,20}$/;
const WRITERS = ['super_admin', 'school_admin', 'admin', 'head_teacher', 'deputy_principal'];

// A grid is { Monday: [cell x PERIODS], ... }. A cell is a lesson
// ({ subject }) or the fixed break ({ break: true, label }). Anything else
// is refused, and only the known fields are kept.
export function cleanGrid(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Send the timetable as days and periods.');
  const out = {};
  for (const day of DAYS) {
    const row = raw[day];
    if (!Array.isArray(row) || row.length !== PERIODS.length) bad(`${day} needs ${PERIODS.length} periods.`);
    out[day] = row.map((cell, i) => {
      if (!cell || typeof cell !== 'object') bad('Each period needs a subject.');
      if (isBreak(i)) return { break: true, label: String(cell.label || '').slice(0, 40) };
      const subject = String(cell.subject ?? '').trim();
      if (!subject || subject.length > 80) bad('Each lesson needs a subject of up to 80 letters.');
      return { subject };
    });
  }
  return out;
}

export default async function timetableRoutes(app) {
  const db = app.db;

  // Teachers placed in two classes at once, from the saved timetables.
  async function clashesFor(schoolId) {
    const [tt, links] = await Promise.all([
      db.query('select class_key, grid from timetables where school_id = $1', [schoolId]),
      db.query(
        `select u.id as user_id, coalesce(nullif(u.name, ''), u.email) as name, c.name as class_name, sc.subject
           from staff_classes sc
           join users u on u.id = sc.user_id
           join classes c on c.id = sc.class_id
          where c.school_id = $1 and u.status = 'active'`,
        [schoolId]
      ),
    ]);
    const keyByName = Object.fromEntries(CLASSES.map((c) => [c.name, c.id]));
    const timetables = Object.fromEntries(tt.rows.map((r) => [r.class_key, r.grid]));
    const assignments = links.rows
      .filter((l) => keyByName[l.class_name])
      .map((l) => ({ userId: l.user_id, name: l.name, classKey: keyByName[l.class_name], subject: l.subject }));
    return findClashes(timetables, assignments);
  }

  app.get('/api/timetable/clashes', async (request) => {
    assertArea(request.user, 'timetable');
    return { clashes: await clashesFor(request.user.schoolId) };
  });

  app.get('/api/timetable', async (request) => {
    assertArea(request.user, 'timetable');
    const rows = await db.query('select class_key, grid, updated_at from timetables where school_id = $1', [
      request.user.schoolId,
    ]);
    const timetables = {};
    for (const r of rows.rows) timetables[r.class_key] = { grid: r.grid, updatedAt: r.updated_at };
    return { timetables };
  });

  app.put('/api/timetable/:classKey', async (request) => {
    assertArea(request.user, 'timetable');
    if (!WRITERS.includes(request.user.role)) {
      throw new AppError(403, 'area_denied', 'Only a school admin or head teacher can save a timetable.');
    }
    const key = String(request.params.classKey || '');
    if (!CLASS_KEY.test(key)) bad('Choose a class.');
    const grid = cleanGrid(request.body?.grid);
    await db.query(
      `insert into timetables (school_id, class_key, grid, updated_by)
       values ($1, $2, $3, $4)
       on conflict (school_id, class_key)
       do update set grid = excluded.grid, updated_by = excluded.updated_by, updated_at = now()`,
      [request.user.schoolId, key, JSON.stringify(grid), request.user.id]
    );
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'timetable.save',
      table: 'timetables',
      rowId: null,
      after: { classKey: key },
      ip: request.ip,
    });
    // Clashes only warn: the timetable is saved either way.
    return { ok: true, clashes: await clashesFor(request.user.schoolId) };
  });
}
