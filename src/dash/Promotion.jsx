import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { useConfirm } from '../lib/ui.jsx';

// Move whole classes up at the end of the year. The learners who finish leave
// the active list but are kept. A promotion can be undone.
export default function Promotion() {
  const { reload } = useStore();
  const confirm = useConfirm();
  const [classes, setClasses] = useState([]);
  const [history, setHistory] = useState([]);
  const [targets, setTargets] = useState({});
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [plan, past] = await Promise.all([apiRequest('/api/promotions/plan'), apiRequest('/api/promotions')]);
      setClasses(plan.classes || []);
      setHistory(past.promotions || []);
      setTargets(Object.fromEntries((plan.classes || []).map((c) => [c.id, c.suggestedTo || 'leave'])));
    } catch (e) {
      setMessage(e.message || 'Could not load the classes.');
    }
  };
  useEffect(() => { load(); }, []);

  const rows = classes.filter((c) => c.learners > 0);
  const total = rows.reduce((n, c) => n + c.learners, 0);
  const nameOf = (id) => classes.find((c) => c.id === id)?.name || '';

  const run = async () => {
    if (!rows.length) return setMessage('No class has learners to promote.');
    const ok = await confirm({
      title: `Promote ${total} learners?`,
      body: `This moves learners in ${rows.length} classes. You can undo it from the list below until someone changes those learners.`,
      confirmLabel: 'Promote',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const moves = rows.map((c) => ({ fromClassId: c.id, toClassId: targets[c.id] === 'leave' ? null : targets[c.id] }));
      const res = await apiRequest('/api/promotions', { method: 'POST', body: { label: label.trim(), moves } });
      setMessage(`${res.moved} learners moved.`);
      setLabel('');
      await load();
      if (reload) await reload();
    } catch (e) {
      setMessage(e.message || 'Could not promote the classes.');
    } finally {
      setBusy(false);
    }
  };

  const undo = async (p) => {
    const ok = await confirm({
      title: 'Undo this promotion?',
      body: 'These learners go back to their old classes. Learners changed since the promotion stay where they are.',
      confirmLabel: 'Undo promotion',
    });
    if (!ok) return;
    try {
      const res = await apiRequest(`/api/promotions/${p.id}/undo`, { method: 'POST', body: {} });
      setMessage(
        res.skipped
          ? `${res.restored} learners put back. ${res.skipped} were left alone because they were changed after the promotion.`
          : `${res.restored} learners put back.`
      );
      await load();
      if (reload) await reload();
    } catch (e) {
      setMessage(e.message || 'Could not undo the promotion.');
    }
  };

  return (
    <div className="panel no-print" style={{ marginTop: '1.2rem' }}>
      <div className="panel-head"><h3>Year-end promotion</h3></div>
      <div className="panel-body">
        {message && <p role="status" style={{ marginBottom: '0.8rem' }}>{message}</p>}
        <p className="label plain" style={{ marginBottom: '0.8rem' }}>
          Choose where each class goes. “Leaves school” takes the learners off the active list; their records stay.
          Do this after the last term’s reports are printed.
        </p>
        {rows.length === 0 && <p>No class has learners yet.</p>}
        {rows.map((c) => (
          <div key={c.id} className="row" style={{ gap: '0.8rem', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
            <b style={{ minWidth: '8rem' }}>{c.name}</b>
            <span className="label plain">{c.learners} learners →</span>
            <select
              aria-label={`Where ${c.name} goes`}
              value={targets[c.id] || 'leave'}
              onChange={(e) => setTargets({ ...targets, [c.id]: e.target.value })}
            >
              {classes.filter((o) => o.id !== c.id).map((o) => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
              <option value="leave">Leaves school</option>
            </select>
          </div>
        ))}
        {rows.length > 0 && (
          <div className="row" style={{ gap: '0.8rem', marginTop: '0.8rem', flexWrap: 'wrap' }}>
            <input
              value={label}
              maxLength={80}
              placeholder="Name, for example End of 2026"
              aria-label="Name of this promotion"
              onChange={(e) => setLabel(e.target.value)}
            />
            <button className="btn btn-ink btn-sm" onClick={run} disabled={busy}>
              Promote {total} learners
            </button>
          </div>
        )}

        {history.length > 0 && (
          <div style={{ marginTop: '1.2rem' }}>
            <b>Past promotions</b>
            {history.map((p) => (
              <div key={p.id} className="row" style={{ gap: '0.8rem', alignItems: 'center', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                <span>{new Date(p.createdAt).toLocaleDateString('en-KE')} · {p.label || 'Promotion'} · {p.moved} learners</span>
                {p.undoneAt ? (
                  <span className="label plain">Undone</span>
                ) : (
                  <button className="btn btn-sm" onClick={() => undo(p)}>Undo</button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
