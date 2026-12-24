import { assertArea } from '../access.js';
import { AppError, bad } from '../errors.js';
import { audit } from '../audit.js';
import { canManage } from '../../src/lib/rules.js';
import { CURRICULA, cleanScale, defaultMins } from '../../src/lib/grading.js';

export default async function gradingRoutes(app) {
  const db = app.db;

  // Every signed-in role may read the scale, since marks show as grades.
  app.get('/api/grading', async (request) => {
    assertArea(request.user, 'overview');
    const rows = await db.query('select curriculum, mins from grading_scales where school_id = $1', [
      request.user.schoolId,
    ]);
    const scales = Object.fromEntries(CURRICULA.map((c) => [c, defaultMins(c)]));
    for (const r of rows.rows) {
      if (!scales[r.curriculum]) continue;
      try {
        scales[r.curriculum] = cleanScale(r.curriculum, r.mins);
      } catch {
        // A damaged row falls back to the built-in scale.
      }
    }
    return { scales };
  });

  app.put('/api/grading/:curriculum', async (request) => {
    if (!canManage(request.user.role)) {
      throw new AppError(403, 'area_denied', 'Only a school admin can change the grading scale.');
    }
    const curriculum = String(request.params.curriculum || '');
    if (!CURRICULA.includes(curriculum)) bad('Choose CBE or 8-4-4.');
    let mins;
    try {
      mins = cleanScale(curriculum, request.body?.mins);
    } catch (e) {
      bad(e.message);
    }
    await db.query(
      `insert into grading_scales (school_id, curriculum, mins, updated_by)
       values ($1, $2, $3, $4)
       on conflict (school_id, curriculum)
       do update set mins = excluded.mins, updated_by = excluded.updated_by, updated_at = now()`,
      [request.user.schoolId, curriculum, JSON.stringify(mins), request.user.id]
    );
    await audit(db, {
      schoolId: request.user.schoolId,
      actorId: request.user.id,
      action: 'grading.save',
      table: 'grading_scales',
      rowId: null,
      after: { curriculum, mins },
      ip: request.ip,
    });
    return { ok: true, mins };
  });
}
