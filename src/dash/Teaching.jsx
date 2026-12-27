import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api.js';

// Who teaches what. A teacher only sees the classes ticked here.
export default function Teaching() {
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [openId, setOpenId] = useState('');
  const [picked, setPicked] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [boot, res] = await Promise.all([apiRequest('/api/bootstrap'), apiRequest('/api/teaching')]);
      setClasses(boot.classes || []);
      setTeachers(res.teachers || []);
    } catch (e) {
      setMessage(e.message || 'Could not load teachers.');
    }
  };
  useEffect(() => { load(); }, []);

  const nameOf = (id) => classes.find((c) => c.id === id)?.name || 'Class';
  const summary = (t) => {
    if (!t.assignments.length) return 'No classes yet';
    const byClass = new Map();
    for (const a of t.assignments) {
      if (!byClass.has(a.classId)) byClass.set(a.classId, []);
      byClass.get(a.classId).push(a.subject);
    }
    return [...byClass].map(([id, s]) => (s.includes('*') ? nameOf(id) : `${nameOf(id)} (${s.join(', ')})`)).join(' · ');
  };

  const open = (t) => {
    const p = {};
    for (const a of t.assignments) p[`${a.classId}|${a.subject}`] = true;
    setPicked(p);
    setOpenId(t.id);
    setMessage('');
  };
  const flip = (key) => setPicked((p) => ({ ...p, [key]: !p[key] }));

  const save = async () => {
    setBusy(true);
    setMessage('');
    try {
      const assignments = Object.keys(picked)
        .filter((k) => picked[k])
        .map((k) => { const i = k.indexOf('|'); return { classId: k.slice(0, i), subject: k.slice(i + 1) }; });
      await apiRequest(`/api/teaching/${openId}`, { method: 'PUT', body: { assignments } });
      setOpenId('');
      await load();
      setMessage('Saved. The teacher sees these classes next time the page loads.');
    } catch (e) {
      setMessage(e.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  if (!teachers.length && !message) return null;

  return (
    <div className="panel" style={{ marginTop: '1.2rem' }}>
      <div className="panel-head"><h3>Teaching assignments</h3></div>
      <p style={{ fontSize: '0.85rem', color: 'var(--muted)', padding: '0 1rem' }}>
        Tick the classes each teacher works with. Tick a single learning area instead of the whole class to limit marks entry to it.
      </p>
      {message && <p role="status" style={{ padding: '0 1rem', fontSize: '0.85rem' }}>{message}</p>}
      <div style={{ padding: '0.6rem 1rem 1rem', display: 'grid', gap: '0.6rem' }}>
        {teachers.map((t) => (
          <div key={t.id} style={{ border: '2px solid var(--ink)', borderRadius: 'var(--radius)', padding: '0.7rem 0.9rem', background: 'var(--white)' }}>
            <div className="row" style={{ justifyContent: 'space-between', gap: '0.8rem', flexWrap: 'wrap' }}>
              <div><b>{t.name}</b><div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{summary(t)}</div></div>
              {openId === t.id
                ? <span className="row"><button className="btn btn-sm" onClick={() => setOpenId('')}>Cancel</button><button className="btn btn-ink btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button></span>
                : <button className="btn btn-sm" onClick={() => open(t)}>Edit</button>}
            </div>
            {openId === t.id && (
              <div style={{ marginTop: '0.7rem', display: 'grid', gap: '0.6rem' }}>
                {classes.map((c) => {
                  const whole = !!picked[`${c.id}|*`];
                  return (
                    <div key={c.id}>
                      <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontWeight: 600 }}>
                        <input type="checkbox" checked={whole} onChange={() => flip(`${c.id}|*`)} /> {c.name} · whole class
                      </label>
                      {!whole && (c.subjects || []).length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem 0.9rem', margin: '0.3rem 0 0 1.6rem', fontSize: '0.85rem' }}>
                          {c.subjects.map((s) => (
                            <label key={s.id} style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                              <input type="checkbox" checked={!!picked[`${c.id}|${s.name}`]} onChange={() => flip(`${c.id}|${s.name}`)} /> {s.name}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
