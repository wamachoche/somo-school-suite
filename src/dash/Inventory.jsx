import { useEffect, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { PageHead, Empty, Modal } from './ui.jsx';

export default function Inventory() {
  const { session } = useStore();
  const role = session?.role || 'admin';
  const canManage = role === 'admin' || role === 'school_admin' || role === 'super_admin';
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ name: '', category: '', quantity: 0, unit: 'pcs', reorderLevel: 0 });
  const [move, setMove] = useState({ id: null, type: 'in', quantity: 1, note: '' });

  const load = async () => {
    if (isDemoMode()) { setError('The demo runs in this browser only. Sign in to use inventory.'); return; }
    setBusy(true); setError('');
    try {
      const r = await apiRequest('/api/inventory');
      setItems(r.items || []);
    } catch (e) { setError(e.message || 'Could not load inventory.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { load(); }, []);

  const addItem = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setError('Enter a name.'); return; }
    try {
      await apiRequest('/api/inventory', { method: 'POST', body: { name: form.name.trim(), category: form.category.trim(), quantity: Number(form.quantity) || 0, unit: form.unit.trim() || 'pcs', reorderLevel: Number(form.reorderLevel) || 0 } });
      setModal(null); setForm({ name: '', category: '', quantity: 0, unit: 'pcs', reorderLevel: 0 }); await load();
    } catch (e) { setError(e.message || 'Could not add item.'); }
  };

  const doMove = async (e) => {
    e.preventDefault();
    if (!move.id) return;
    try {
      await apiRequest(`/api/inventory/${move.id}/move`, { method: 'POST', body: { type: move.type, quantity: Number(move.quantity) || 1, note: move.note.trim() } });
      setMove({ id: null, type: 'in', quantity: 1, note: '' }); await load();
    } catch (e) { setError(e.message || 'Could not move stock.'); }
  };

  return (
    <div className="page">
      <PageHead eyebrow={`${items.length} items`} title="Inventory" sub="Stock levels and movements."
        actions={canManage ? <button className="btn btn-ink btn-sm" onClick={() => { setForm({ name: '', category: '', quantity: 0, unit: 'pcs', reorderLevel: 0 }); setError(''); setModal('add'); }}>+ Add item</button> : null} />
      {error && <p style={{ color: 'crimson', marginBottom: '1rem' }}>{error}</p>}
      <div className="panel">
        <div className="panel-head"><h3>Items</h3><button className="btn btn-sm" onClick={load} disabled={busy}>Refresh</button></div>
        <div className="table-wrap">
          {items.length ? (
            <table className="table">
              <thead><tr><th>Name</th><th>Category</th><th>Quantity</th><th>Unit</th><th>Reorder</th><th>Actions</th></tr></thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id}>
                    <td data-label="Name">{it.name}</td>
                    <td data-label="Category">{it.category}</td>
                    <td data-label="Quantity">{it.quantity}</td>
                    <td data-label="Unit">{it.unit}</td>
                    <td data-label="Reorder">{it.reorderLevel}</td>
                    <td data-label="Actions">
                      <button className="btn btn-sm" onClick={() => setMove({ id: it.id, type: 'in', quantity: 1, note: '' })}>Stock in/out</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No items yet.</Empty>}
        </div>
      </div>
      {move.id && (
        <div className="panel" style={{ marginTop: '1rem' }}>
          <div className="panel-head"><h3>Stock movement</h3></div>
          <div className="panel-body">
            <form onSubmit={doMove} noValidate>
              <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
                <select value={move.type} onChange={(e) => setMove({ ...move, type: e.target.value })}>
                  <option value="in">Stock in</option>
                  <option value="out">Stock out</option>
                </select>
                <input type="number" min="1" value={move.quantity} onChange={(e) => setMove({ ...move, quantity: e.target.value })} style={{ width: '5rem' }} />
                <input placeholder="note" value={move.note} onChange={(e) => setMove({ ...move, note: e.target.value })} />
                <button className="btn btn-ink btn-sm" type="submit">Apply</button>
                <button className="btn btn-sm" type="button" onClick={() => setMove({ id: null, type: 'in', quantity: 1, note: '' })}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {modal === 'add' && (
        <Modal title="Add an item" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-ink" form="item-form" type="submit">Save</button></>}>
          <form id="item-form" onSubmit={addItem} noValidate>
            <div className="field"><label>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></div>
            <div className="field"><label>Category</label><input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            <div className="field"><label>Quantity</label><input type="number" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
            <div className="field"><label>Unit</label><input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
            <div className="field"><label>Reorder level</label><input type="number" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} /></div>
          </form>
        </Modal>
      )}
    </div>
  );
}