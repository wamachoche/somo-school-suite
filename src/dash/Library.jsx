import { useEffect, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { PageHead, Empty, Modal } from './ui.jsx';

export default function Library() {
  const { session } = useStore();
  const role = session?.role || 'admin';
  const canManage = role === 'admin' || role === 'school_admin' || role === 'super_admin' || role === 'librarian';
  const [books, setBooks] = useState([]);
  const [loans, setLoans] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ title: '', author: '', isbn: '', copies: 1 });

  const load = async () => {
    if (isDemoMode()) { setError('The demo runs in this browser only. Sign in to use the library.'); return; }
    setBusy(true); setError('');
    try {
      const b = await apiRequest('/api/library/books');
      setBooks(b.books || []);
      const l = await apiRequest('/api/library/loans');
      setLoans(l.loans || []);
    } catch (e) { setError(e.message || 'Could not load library.'); }
    finally { setBusy(false); }
  };

  useEffect(() => { load(); }, []);

  const addBook = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) { setError('Enter a title.'); return; }
    try {
      await apiRequest('/api/library/books', { method: 'POST', body: { title: form.title.trim(), author: form.author.trim(), isbn: form.isbn.trim(), copies: Number(form.copies) || 1 } });
      setModal(null); setForm({ title: '', author: '', isbn: '', copies: 1 }); await load();
    } catch (e) { setError(e.message || 'Could not add book.'); }
  };

  const borrow = async (bookId) => {
    try {
      await apiRequest('/api/library/loans', { method: 'POST', body: { bookId } });
      await load();
    } catch (e) { setError(e.message || 'Could not borrow.'); }
  };

  const returnLoan = async (loanId) => {
    try {
      await apiRequest(`/api/library/loans/${loanId}/return`, { method: 'POST' });
      await load();
    } catch (e) { setError(e.message || 'Could not return.'); }
  };

  return (
    <div className="page">
      <PageHead eyebrow={`${books.length} books`} title="Library" sub="Catalogue, loans and returns."
        actions={canManage ? <button className="btn btn-ink btn-sm" onClick={() => { setForm({ title: '', author: '', isbn: '', copies: 1 }); setError(''); setModal('add'); }}>+ Add book</button> : null} />
      {error && <p style={{ color: 'crimson', marginBottom: '1rem' }}>{error}</p>}
      <div className="panel" style={{ marginBottom: '1rem' }}>
        <div className="panel-head"><h3>Books</h3><button className="btn btn-sm" onClick={load} disabled={busy}>Refresh</button></div>
        <div className="table-wrap">
          {books.length ? (
            <table className="table">
              <thead><tr><th>Title</th><th>Author</th><th>Copies</th><th>Available</th><th>Actions</th></tr></thead>
              <tbody>
                {books.map((b) => (
                  <tr key={b.id}>
                    <td data-label="Title">{b.title}</td>
                    <td data-label="Author">{b.author}</td>
                    <td data-label="Copies">{b.copies}</td>
                    <td data-label="Available">{b.available}</td>
                    <td data-label="Actions">
                      {b.available > 0 && <button className="btn btn-sm" onClick={() => borrow(b.id)}>Borrow</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No books yet.</Empty>}
        </div>
      </div>
      <div className="panel">
        <div className="panel-head"><h3>Loans</h3></div>
        <div className="table-wrap">
          {loans.length ? (
            <table className="table">
              <thead><tr><th>Book</th><th>Learner</th><th>Borrowed</th><th>Due</th><th>Returned</th><th></th></tr></thead>
              <tbody>
                {loans.map((l) => (
                  <tr key={l.id}>
                    <td data-label="Book">{l.bookTitle}</td>
                    <td data-label="Learner">{l.learnerName || '—'}</td>
                    <td data-label="Borrowed">{l.borrowedOn}</td>
                    <td data-label="Due">{l.dueOn || '—'}</td>
                    <td data-label="Returned">{l.returnedOn || '—'}</td>
                    <td>{!l.returnedOn && <button className="btn btn-sm" onClick={() => returnLoan(l.id)}>Return</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No loans yet.</Empty>}
        </div>
      </div>
      {modal === 'add' && (
        <Modal title="Add a book" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-ink" form="book-form" type="submit">Save</button></>}>
          <form id="book-form" onSubmit={addBook} noValidate>
            <div className="field"><label>Title</label><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus /></div>
            <div className="field"><label>Author</label><input value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} /></div>
            <div className="field"><label>ISBN</label><input value={form.isbn} onChange={(e) => setForm({ ...form, isbn: e.target.value })} /></div>
            <div className="field"><label>Copies</label><input type="number" min="1" value={form.copies} onChange={(e) => setForm({ ...form, copies: e.target.value })} /></div>
          </form>
        </Modal>
      )}
    </div>
  );
}