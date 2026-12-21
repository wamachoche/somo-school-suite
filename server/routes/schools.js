import { AppError, bad } from '../errors.js';
import { isUuid } from '../rows.js';
import { pageWindow, requiredText, text } from '../util.js';

export default async function schoolsRoutes(app) {
  const db = app.db;

  app.get('/api/schools', async (request) => {
    if (request.user.role !== 'super_admin') throw new AppError(403, 'area_denied', 'Only a super admin can view all schools.');
    const total = await db.query('select count(*)::int as n from schools');
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await db.query(
      `select s.*,
              (select count(*)::int from learners l where l.school_id = s.id and l.deleted_at is null) as learners,
              (select count(*)::int from users u where u.school_id = s.id) as users
         from schools s
         order by s.name
         limit ${window.size} offset ${window.offset}`,
      []
    );
    return { schools: rows.rows.map(schoolDto), page: window.page, pages: window.pages, total: total.rows[0].n };
  });

  app.post('/api/schools', async (request) => {
    if (request.user.role !== 'super_admin') throw new AppError(403, 'area_denied', 'Only a super admin can create schools.');
    const body = request.body || {};
    const name = requiredText(body.name, 'school name', 160);
    const county = text(body.county, 80);
    const code = (text(body.code, 20) || name.slice(0, 4).toUpperCase()).toUpperCase();
    const inserted = await db.query(
      `insert into schools (name, county, code) values ($1,$2,$3) returning *`,
      [name, county, code]
    );
    return { school: schoolDto(inserted.rows[0]) };
  });
}

function schoolDto(row) {
  return { id: row.id, name: row.name, county: row.county, code: row.code, learners: row.learners ?? 0, users: row.users ?? 0 };
}