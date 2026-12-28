import { useEffect, useState } from 'react';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { PageHead, Empty, Modal } from './ui.jsx';
import { useToast, useConfirm } from '../lib/ui.jsx';

export default function ModuleCrud({ title, endpoint, columns, fields, defaultForm }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(defaultForm || {});
  const say = useToast();
  const confirm = useConfirm();

  const load = async () => {
    if (isDemoMode()) { setError('The demo runs in this browser only. Sign in to use this module.'); return; }
    setBusy(true); setError('');
    try {
      const r = await apiRequest(endpoint);
      setItems(r.items || []);
    } catch (e) { setError(e.message || 'Could not load.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { load(); }, []);

  const add = async (e) => {
    e.preventDefault();
    // Optimistic: show the new row right away, then confirm with the server.
    const tempId = `tmp-${Date.now()}`;
    const optimistic = { id: tempId, ...form };
    setItems((prev) => [optimistic, ...prev]);
    setModal(null); setForm(defaultForm || {});
    try {
      await apiRequest(endpoint, { method: 'POST', body: form });
      await load();
      say('Record saved.');
    } catch (err) {
      setItems((prev) => prev.filter((x) => x.id !== tempId));
      setError(err.message || 'Could not save.');
      say(err.message || 'Could not save.', 'error');
    }
  };

  const remove = async (id) => {
    const ok = await confirm({
      title: 'Remove this record?',
      body: 'The record will be deleted. This step cannot be undone.',
      confirmLabel: 'Remove record',
      danger: true,
    });
    if (!ok) return;
    // Optimistic: drop the row immediately, restore on failure.
    const snapshot = items;
    setItems((prev) => prev.filter((x) => x.id !== id));
    try {
      await apiRequest(`${endpoint}/${id}`, { method: 'DELETE' });
      say('Record removed.');
    } catch (err) {
      setItems(snapshot);
      setError(err.message || 'Could not remove.');
      say(err.message || 'Could not remove.', 'error');
    }
  };

  return (
    <div className="page">
      <PageHead eyebrow={`${items.length} records`} title={title} sub=""
        actions={<button className="btn btn-ink btn-sm" onClick={() => { setForm(defaultForm || {}); setError(''); setModal('add'); }}>+ Add</button>} />
      {error && <p style={{ color: 'crimson', marginBottom: '1rem' }}>{error}</p>}
      <div className="panel">
        <div className="panel-head"><h3>{title}</h3><button className="btn btn-sm" onClick={load} disabled={busy}>Refresh</button></div>
        <div className="table-wrap">
          {items.length ? (
            <table className="table">
              <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}<th></th></tr></thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    {columns.map((c) => <td key={c.key} data-label={c.label}>{String(it[c.key] ?? '')}</td>)}
                    <td><button className="btn btn-sm btn-danger" onClick={() => remove(it.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No records yet.</Empty>}
        </div>
      </div>
      {modal === 'add' && (
        <Modal title={`Add ${title}`} onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-ink" form="m-form" type="submit">Save</button></>}>
          <form id="m-form" onSubmit={add} noValidate>
            {fields.map((f) => (
              <div className="field" key={f.name}>
                <label>{f.label}</label>
                {f.type === 'select' ? (
                  <select value={form[f.name] || ''} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })}>
                    {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                ) : (
                  <input type={f.type || 'text'} value={form[f.name] ?? ''} onChange={(e) => setForm({ ...form, [f.name]: e.target.value })} />
                )}
              </div>
            ))}
          </form>
        </Modal>
      )}
    </div>
  );
}