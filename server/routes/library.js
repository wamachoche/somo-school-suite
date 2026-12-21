import { assertArea } from '../access.js';
import { AppError, bad, notFound } from '../errors.js';
import { audit } from '../audit.js';
import { isUuid } from '../rows.js';
import { optionalDate, pageWindow, requiredText, text } from '../util.js';
import { canManage } from '../../src/lib/rules.js';

export default async function libraryRoutes(app) {
  const db = app.db;

  app.get('/api/library/books', async (request) => {
    assertArea(request.user, 'library');
    const { q } = request.query || {};
    const where = ['b.school_id = $1'];
    const params = [request.user.schoolId];
    if (text(q)) {
      params.push(`%${text(q, 60)}%`);
      where.push(`(b.title ilike $${params.length} or b.author ilike $${params.length} or b.isbn ilike $${params.length})`);
    }
    const total = await db.query(`select count(*)::int as n from books b where ${where.join(' and ')}`, params);
    const window = pageWindow(total.rows[0].n, request.query?.page, request.query?.size);
    const rows = await db.query(
      `select b.* from books b where ${where.join(' and ')} order by b.title limit ${window.size} offset ${window.offset}`,
      params
    );
    return { books: rows.rows.map(bookDto), page: window.page, pages: window.pages, total: total.rows[0].n };
  });

  app.post('/api/library/books', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can add books.');
    assertArea(request.user, 'library');
    const body = request.body || {};
    const title = requiredText(body.title, 'title', 200);
    const author = text(body.author, 200);
    const isbn = text(body.isbn, 40);
    const copies = Math.max(1, Number(body.copies) || 1);
    const inserted = await db.query(
      `insert into books (school_id, title, author, isbn, copies, available) values ($1,$2,$3,$4,$5,$5) returning *`,
      [request.user.schoolId, title, author, isbn || null, copies]
    );
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'book.create', table: 'books', rowId: inserted.rows[0].id, after: { title, author, copies }, ip: request.ip });
    return { book: bookDto(inserted.rows[0]) };
  });

  app.patch('/api/library/books/:id', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can change books.');
    assertArea(request.user, 'library');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from books where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    const body = request.body || {};
    const changes = {};
    if (body.title !== undefined) changes.title = requiredText(body.title, 'title', 200);
    if (body.author !== undefined) changes.author = text(body.author, 200);
    if (body.isbn !== undefined) changes.isbn = text(body.isbn, 40) || null;
    if (body.copies !== undefined) {
      const c = Math.max(0, Number(body.copies) || 0);
      changes.copies = c;
      const loaned = found.rows[0].copies - found.rows[0].available;
      changes.available = Math.max(0, c - loaned);
    }
    if (!Object.keys(changes).length) bad('There is nothing to change.');
    const fields = Object.keys(changes);
    const values = fields.map((f) => changes[f]);
    const sets = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');
    const updated = await db.query(`update books set ${sets} where id = $1 and school_id = $${fields.length + 2} returning *`, [request.params.id, ...values, request.user.schoolId]);
    return { book: bookDto(updated.rows[0]) };
  });

  app.delete('/api/library/books/:id', async (request) => {
    if (!canManage(request.user.role)) throw new AppError(403, 'area_denied', 'Only a school admin can remove books.');
    assertArea(request.user, 'library');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from books where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    await db.query('delete from books where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'book.delete', table: 'books', rowId: request.params.id, before: bookDto(found.rows[0]), ip: request.ip });
    return { ok: true };
  });

  app.get('/api/library/loans', async (request) => {
    assertArea(request.user, 'library');
    const rows = await db.query(
      `select l.*, b.title as book_title, lr.name as learner_name
         from book_loans l
         join books b on b.id = l.book_id
         left join learners lr on lr.id = l.learner_id
        where l.school_id = $1
        order by l.borrowed_on desc, l.created_at desc
        limit 200`,
      [request.user.schoolId]
    );
    return { loans: rows.rows.map(loanDto) };
  });

  app.post('/api/library/loans', async (request) => {
    assertArea(request.user, 'library');
    const body = request.body || {};
    if (!isUuid(body.bookId)) bad('Choose a book.');
    const book = await db.query('select * from books where id = $1 and school_id = $2', [body.bookId, request.user.schoolId]);
    if (!book.rowCount) notFound();
    if (book.rows[0].available <= 0) bad('No copies available.');
    const learnerId = body.learnerId ? String(body.learnerId) : null;
    if (learnerId && !isUuid(learnerId)) bad('Choose a learner.');
    if (learnerId) {
      const lr = await db.query('select id from learners where id = $1 and school_id = $2 and deleted_at is null', [learnerId, request.user.schoolId]);
      if (!lr.rowCount) notFound();
    }
    const dueOn = optionalDate(body.dueOn, 'due date');
    const loan = await db.query(
      `insert into book_loans (school_id, book_id, learner_id, user_id, borrowed_on, due_on)
       values ($1,$2,$3,$4,current_date,$5) returning *`,
      [request.user.schoolId, body.bookId, learnerId, request.user.id, dueOn]
    );
    await db.query('update books set available = available - 1 where id = $1', [body.bookId]);
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'loan.create', table: 'book_loans', rowId: loan.rows[0].id, after: { bookId: body.bookId, learnerId }, ip: request.ip });
    const full = await db.query(`select l.*, b.title as book_title, lr.name as learner_name from book_loans l join books b on b.id=l.book_id left join learners lr on lr.id=l.learner_id where l.id=$1`, [loan.rows[0].id]);
    return { loan: loanDto(full.rows[0]) };
  });

  app.post('/api/library/loans/:id/return', async (request) => {
    assertArea(request.user, 'library');
    if (!isUuid(request.params.id)) notFound();
    const found = await db.query('select * from book_loans where id = $1 and school_id = $2', [request.params.id, request.user.schoolId]);
    if (!found.rowCount) notFound();
    if (found.rows[0].returned_on) bad('That book is already returned.');
    await db.query('update book_loans set returned_on = current_date where id = $1', [request.params.id]);
    await db.query('update books set available = available + 1 where id = $1', [found.rows[0].book_id]);
    await audit(db, { schoolId: request.user.schoolId, actorId: request.user.id, action: 'loan.return', table: 'book_loans', rowId: request.params.id, ip: request.ip });
    return { ok: true };
  });
}

function bookDto(row) {
  return { id: row.id, title: row.title, author: row.author, isbn: row.isbn, copies: row.copies, available: row.available };
}
function loanDto(row) {
  return { id: row.id, bookId: row.book_id, bookTitle: row.book_title, learnerId: row.learner_id, learnerName: row.learner_name, borrowedOn: row.borrowed_on, dueOn: row.due_on, returnedOn: row.returned_on };
}