import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { money } from '../lib/seed.js';

// A school admin sets the fees per class and grants bursaries (a percentage off).
// New invoices use these; an invoice that already has a payment is never changed.
export default function FeeSetup() {
  const { data } = useStore();
  const [classes, setClasses] = useState([]);
  const [bursaries, setBursaries] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ learnerId: '', percent: '', note: '' });

  const load = async () => {
    try {
      const [s, b] = await Promise.all([apiRequest('/api/fee-structures'), apiRequest('/api/bursaries')]);
      setClasses(s.classes || []);
      setBursaries(b.bursaries || []);
    } catch (e) {
      setMessage(e.message || 'Could not load fee settings.');
    }
  };
  useEffect(() => { load(); }, []);

  const items = (c) => drafts[c.id] || c.items.map((i) => ({ description: i.description, amount: String(i.amount) }));
  const setItems = (c, next) => setDrafts({ ...drafts, [c.id]: next });
  const total = (list) => list.reduce((n, i) => n + (Number(i.amount) || 0), 0);

  const saveStructure = async (c) => {
    const list = items(c).map((i) => ({ description: i.description.trim(), amount: Number(i.amount) }));
    try {
      await apiRequest(`/api/fee-structures/${c.id}`, { method: 'PUT', body: { items: list } });
      setDrafts(({ [c.id]: _gone, ...rest }) => rest);
      setMessage(`${c.name} fees saved. They apply to invoices made from now on.`);
      load();
    } catch (e) {
      setMessage(e.message || 'Could not save the fees.');
    }
  };
  const resetStructure = async (c) => {
    try {
      await apiRequest(`/api/fee-structures/${c.id}`, { method: 'DELETE' });
      setDrafts(({ [c.id]: _gone, ...rest }) => rest);
      setMessage(`${c.name} is back to the standard fees.`);
      load();
    } catch (e) {
      setMessage(e.message || 'Could not reset the fees.');
    }
  };

  const grant = async () => {
    const percent = Number(form.percent);
    if (!form.learnerId) return setMessage('Choose a learner.');
    if (!Number.isInteger(percent) || percent < 1 || percent > 100) return setMessage('The bursary must be a whole percentage from 1 to 100.');
    try {
      const res = await apiRequest(`/api/bursaries/${form.learnerId}`, { method: 'PUT', body: { percent, note: form.note } });
      setMessage(res.invoiceUpdated ? 'Bursary saved and this term’s invoice updated.' : 'Bursary saved. This term’s invoice already has a payment, so it was not changed.');
      setForm({ learnerId: '', percent: '', note: '' });
      load();
    } catch (e) {
      setMessage(e.message || 'Could not save the bursary.');
    }
  };
  const remove = async (b) => {
    try {
      await apiRequest(`/api/bursaries/${b.learnerId}`, { method: 'DELETE' });
      setMessage(`Bursary for ${b.name} removed.`);
      load();
    } catch (e) {
      setMessage(e.message || 'Could not remove the bursary.');
    }
  };

  return (
    <div className="panel no-print" style={{ marginTop: '1.2rem' }}>
      <div className="panel-head"><h3>Fee structure and bursaries</h3></div>
      <div className="panel-body">
        {message && <p role="status" style={{ marginBottom: '0.8rem' }}>{message}</p>}

        {classes.map((c) => {
          const list = items(c);
          return (
            <div key={c.id} style={{ marginBottom: '1rem' }}>
              <b>{c.name}</b> <span className="label plain">{c.custom ? 'Custom fees' : 'Standard fees'} · {money(total(list))} a term</span>
              {list.map((i, n) => (
                <div key={n} style={{ display: 'flex', gap: '0.4rem', margin: '0.3rem 0' }}>
                  <input
                    aria-label={`${c.name} fee name`}
                    value={i.description}
                    maxLength={60}
                    onChange={(e) => setItems(c, list.map((x, k) => (k === n ? { ...x, description: e.target.value } : x)))}
                  />
                  <input
                    aria-label={`${c.name} fee amount`}
                    type="number"
                    min="0"
                    style={{ width: '8rem' }}
                    value={i.amount}
                    onChange={(e) => setItems(c, list.map((x, k) => (k === n ? { ...x, amount: e.target.value } : x)))}
                  />
                  <button className="btn btn-sm" onClick={() => setItems(c, list.filter((_, k) => k !== n))} disabled={list.length < 2}>Remove</button>
                </div>
              ))}
              <button className="btn btn-sm" onClick={() => setItems(c, [...list, { description: '', amount: '0' }])} disabled={list.length >= 12}>Add item</button>{' '}
              <button className="btn btn-ink btn-sm" onClick={() => saveStructure(c)}>Save fees</button>{' '}
              {c.custom && <button className="btn btn-sm" onClick={() => resetStructure(c)}>Use standard fees</button>}
            </div>
          );
        })}

        <h4 style={{ margin: '1rem 0 0.4rem' }}>Bursaries</h4>
        {bursaries.length === 0 && <p className="label plain">No bursaries yet.</p>}
        {bursaries.map((b) => (
          <div key={b.learnerId} style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', margin: '0.3rem 0' }}>
            <span>{b.name} <span className="mono">{b.adm}</span> · {b.percent}% off{b.note ? ` · ${b.note}` : ''}</span>
            <button className="btn btn-sm" onClick={() => remove(b)}>Remove</button>
          </div>
        ))}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.6rem' }}>
          <select aria-label="Learner" value={form.learnerId} onChange={(e) => setForm({ ...form, learnerId: e.target.value })}>
            <option value="">Choose a learner</option>
            {(data?.learners || []).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.adm})</option>)}
          </select>
          <input aria-label="Percent off" type="number" min="1" max="100" placeholder="% off" style={{ width: '5rem' }} value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} />
          <input aria-label="Note" placeholder="Note (optional)" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <button className="btn btn-ink btn-sm" onClick={grant}>Grant bursary</button>
        </div>
      </div>
    </div>
  );
}
