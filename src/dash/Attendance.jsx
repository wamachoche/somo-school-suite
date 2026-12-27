import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { CLASSES } from '../lib/seed.js';
import { PageHead, Empty } from './ui.jsx';
import { apiRequest } from '../lib/api.js';

const STATUSES = ['present', 'absent', 'late', 'excused'];

export default function Attendance() {
  const { data, session } = useStore();
  const role = session?.role || 'admin';
  const isDemo = Boolean(session?.demo);
  const [classes, setClasses] = useState(isDemo ? CLASSES : []);
  const [cls, setCls] = useState(isDemo ? 'g7' : '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [register, setRegister] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');

  const say = (msg) => { setToast(msg); window.setTimeout(() => setToast(''), 2600); };

  // Real sessions use the school's own classes from /api/bootstrap. Demo
  // sessions use the sample classes. No name matching is needed.
  useEffect(() => {
    if (isDemo) {
      setClasses(CLASSES);
      setCls('g7');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const boot = await apiRequest('/api/bootstrap');
        if (cancelled) return;
        const list = boot.classes || [];
        setClasses(list);
        if (list.length) setCls(list[0].id);
      } catch {
        /* ignore */
      }
    })();
    return () => { cancelled = true; };
  }, [isDemo]);

  const loadRegister = async () => {
    if (!cls) return;
    setLoading(true);
    try {
      if (isDemo) {
        const learners = (data.learners || []).filter((l) => l.cls === cls && l.active !== false).sort((a, b) => a.name.localeCompare(b.name));
        setRegister(learners.map((l) => ({ learnerId: l.id, name: l.name, adm: l.adm, status: null, note: '' })));
      } else {
        const res = await apiRequest(`/api/attendance/students?classId=${encodeURIComponent(cls)}&date=${date}`);
        setRegister(res.register || []);
      }
    } catch (e) {
      say(e.message || 'Could not load register.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadRegister(); /* eslint-disable-next-line */ }, [cls, date, isDemo, classes]);

  const setStatus = (learnerId, status) => {
    setRegister((r) => r.map((x) => (x.learnerId === learnerId ? { ...x, status } : x)));
  };
  const setNote = (learnerId, note) => {
    setRegister((r) => r.map((x) => (x.learnerId === learnerId ? { ...x, note } : x)));
  };

  const save = async () => {
    setSaving(true);
    try {
      if (isDemo) {
        say('Attendance saved in this browser (demo).');
      } else {
        const records = register
          .filter((r) => r.status)
          .map((r) => ({ learnerId: r.learnerId, status: r.status, note: r.note }));
        await apiRequest('/api/attendance/students/bulk', { method: 'POST', body: { date, records } });
        say(`Saved ${records.length} attendance records.`);
      }
    } catch (e) {
      say(e.message || 'Could not save attendance.');
    } finally {
      setSaving(false);
    }
  };

  const markAll = (status) => {
    setRegister((r) => r.map((x) => ({ ...x, status })));
  };

  const sendAlerts = async () => {
    if (isDemo) { say('Demo mode: no emails sent.'); return; }
    try {
      const res = await apiRequest('/api/attendance/alerts', { method: 'POST', body: { date, classId: cls } });
      say(`Sent ${res.sent} of ${res.absent} absence notices.`);
    } catch (e) {
      say(e.message || 'Could not send alerts.');
    }
  };

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 };
    for (const r of register) {
      if (r.status && c[r.status] !== undefined) c[r.status] += 1;
      else c.unmarked += 1;
    }
    return c;
  }, [register]);

  return (
    <div className="page">
      <PageHead eyebrow={`${register.length} learners`} title="Attendance"
        sub="Daily register. Mark each learner present, absent, late or excused." />

      <div className="panel no-print">
        <div className="panel-head">
          <div className="toolbar">
            <select value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Class">
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
            <button className="btn btn-sm" onClick={() => markAll('present')}>All present</button>
            <button className="btn btn-ink btn-sm" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save register'}</button>
            {!isDemo && <button className="btn btn-sm" onClick={sendAlerts}>Email absent parents</button>}
          </div>
          <span className="label plain">
            P {counts.present} · A {counts.absent} · L {counts.late} · E {counts.excused} · unmarked {counts.unmarked}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="panel"><Empty>Loading register…</Empty></div>
      ) : register.length ? (
        <div className="panel">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Learner</th><th>Admission</th><th>Status</th><th>Note</th></tr>
              </thead>
              <tbody>
                {register.map((r) => (
                  <tr key={r.learnerId}>
                    <td data-label="Learner">{r.name}</td>
                    <td className="mono" data-label="Admission">{r.adm}</td>
                    <td data-label="Status">
                      <div className="row" style={{ gap: '0.3rem' }}>
                        {STATUSES.map((s) => (
                          <button key={s} type="button"
                            className={`btn btn-sm ${r.status === s ? 'btn-ink' : ''}`}
                            onClick={() => setStatus(r.learnerId, s)}>
                            {s}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td data-label="Note">
                      <input className="input" value={r.note || ''} onChange={(e) => setNote(r.learnerId, e.target.value)} placeholder="optional" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="panel"><Empty>No learners in this class.</Empty></div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
