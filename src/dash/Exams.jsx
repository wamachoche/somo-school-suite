import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { canManage } from '../lib/rules.js';
import { useConfirm } from '../lib/ui.jsx';

// Named exams in a term, each with a weight. The term mark is the weighted
// average of the exams marked so far, so reports keep using one term mark.
export default function Exams() {
  const { session, reload } = useStore();
  const confirm = useConfirm();
  const role = session?.role || 'admin';
  const canSetUp = canManage(role) || role === 'head_teacher' || role === 'deputy_principal';

  const [ref, setRef] = useState({ classes: [], terms: [], currentTerm: null });
  const [termId, setTermId] = useState('');
  const [exams, setExams] = useState([]);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ name: '', weight: '' });

  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [examId, setExamId] = useState('');
  const [learners, setLearners] = useState([]);
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const boot = await apiRequest('/api/bootstrap');
        setRef({ classes: boot.classes || [], terms: boot.terms || [], currentTerm: boot.currentTerm });
        setTermId(boot.currentTerm?.id || boot.terms?.[0]?.id || '');
        setClassId(boot.classes?.[0]?.id || '');
      } catch (e) {
        setMessage(e.message || 'Could not load the classes.');
      }
    })();
  }, []);

  const loadExams = async () => {
    if (!termId) return;
    try {
      const res = await apiRequest(`/api/exams?termId=${termId}`);
      setExams(res.exams || []);
      setExamId((cur) => (res.exams || []).some((x) => x.id === cur) ? cur : res.exams?.[0]?.id || '');
    } catch (e) {
      setMessage(e.message || 'Could not load the exams.');
    }
  };
  useEffect(() => { loadExams(); }, [termId]);

  const subjects = useMemo(() => ref.classes.find((c) => c.id === classId)?.subjects || [], [ref, classId]);
  useEffect(() => {
    setSubjectId((cur) => (subjects.some((s) => s.id === cur) ? cur : subjects[0]?.id || ''));
  }, [subjects]);

  // Learners of the class, and the marks already saved for this exam and learning area.
  useEffect(() => {
    if (!classId || !examId || !subjectId) { setLearners([]); setValues({}); return; }
    (async () => {
      try {
        const all = [];
        let page = 1;
        for (;;) {
          const res = await apiRequest(`/api/learners?classId=${classId}&page=${page}&size=50`);
          all.push(...(res.learners || []).filter((l) => l.active !== false));
          if (page >= (res.pages || 1) || !(res.learners || []).length) break;
          page += 1;
        }
        const saved = await apiRequest(`/api/exams/${examId}/marks?subjectId=${subjectId}`);
        const byLearner = Object.fromEntries((saved.marks || []).map((m) => [m.learnerId, String(m.pct)]));
        setLearners(all.sort((a, b) => a.name.localeCompare(b.name)));
        setValues(byLearner);
      } catch (e) {
        setMessage(e.message || 'Could not load the learners.');
      }
    })();
  }, [classId, examId, subjectId]);

  const totalWeight = exams.reduce((n, x) => n + x.weight, 0);

  const add = async () => {
    try {
      await apiRequest('/api/exams', { method: 'POST', body: { termId, name: form.name, weight: Number(form.weight) } });
      setForm({ name: '', weight: '' });
      setMessage('Exam added.');
      loadExams();
    } catch (e) { setMessage(e.message || 'Could not add the exam.'); }
  };
  const reweigh = async (x, weight) => {
    try {
      await apiRequest(`/api/exams/${x.id}`, { method: 'PATCH', body: { weight: Number(weight) } });
      setMessage(`${x.name} now counts ${weight}. Term marks were rebuilt.`);
      await loadExams();
      if (reload) await reload();
    } catch (e) { setMessage(e.message || 'Could not change the weight.'); loadExams(); }
  };
  const remove = async (x) => {
    const ok = await confirm({
      title: `Remove ${x.name}?`,
      body: 'The exam and all its marks are removed. Term marks are rebuilt. This cannot be undone.',
      confirmLabel: 'Remove exam',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/exams/${x.id}`, { method: 'DELETE' });
      setMessage(`${x.name} removed.`);
      await loadExams();
      if (reload) await reload();
    } catch (e) { setMessage(e.message || 'Could not remove the exam.'); }
  };

  const save = async () => {
    const marks = learners.map((l) => ({ learnerId: l.id, pct: values[l.id] ?? '' }));
    setBusy(true);
    try {
      const res = await apiRequest(`/api/exams/${examId}/marks`, { method: 'PUT', body: { subjectId, marks } });
      setMessage(res.skipped ? `${res.saved} marks saved, ${res.skipped} skipped.` : `${res.saved} marks saved. The term marks were updated.`);
      if (reload) await reload();
    } catch (e) { setMessage(e.message || 'Could not save the marks.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>Exams in a term</h3>
        <select value={termId} onChange={(e) => setTermId(e.target.value)} aria-label="Term">
          {ref.terms.map((t) => <option key={t.id} value={t.id}>{t.label} {t.year}</option>)}
        </select>
      </div>
      <div className="panel-body">
        {message && <p role="status" style={{ marginBottom: '0.8rem' }}>{message}</p>}
        <p className="label plain" style={{ marginBottom: '0.8rem' }}>
          The term mark is the weighted average of the exams marked so far. An exam that has no mark yet is left out, not counted as zero.
          Weights are relative; {totalWeight === 100 ? 'they add up to 100.' : `they add up to ${totalWeight} (100 is easiest to read).`}
        </p>

        {exams.length === 0 && <p>No exams yet for this term. Marks typed straight into the term grid still work.</p>}
        {exams.map((x) => (
          <div key={x.id} className="row" style={{ gap: '0.8rem', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap' }}>
            <b style={{ minWidth: '9rem' }}>{x.name}</b>
            {canSetUp ? (
              <>
                <input
                  type="number" min="1" max="100" defaultValue={x.weight} key={`${x.id}-${x.weight}`}
                  aria-label={`Weight of ${x.name}`} style={{ width: '5rem' }}
                  onBlur={(e) => { if (Number(e.target.value) !== x.weight) reweigh(x, e.target.value); }}
                />
                <span className="label plain">weight</span>
                <button className="btn btn-sm" onClick={() => remove(x)}>Remove</button>
              </>
            ) : (
              <span className="label plain">weight {x.weight}</span>
            )}
          </div>
        ))}

        {canSetUp && exams.length < 8 && (
          <div className="row" style={{ gap: '0.6rem', marginTop: '0.8rem', flexWrap: 'wrap' }}>
            <input value={form.name} maxLength={40} placeholder="Exam name, for example Mid-term" aria-label="Exam name"
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input type="number" min="1" max="100" value={form.weight} placeholder="Weight" aria-label="Weight"
              style={{ width: '6rem' }} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
            <button className="btn btn-ink btn-sm" onClick={add} disabled={!form.name.trim() || !form.weight}>Add exam</button>
          </div>
        )}

        {exams.length > 0 && (
          <div style={{ marginTop: '1.4rem' }}>
            <b>Enter marks</b>
            <div className="toolbar" style={{ margin: '0.6rem 0' }}>
              <select value={examId} onChange={(e) => setExamId(e.target.value)} aria-label="Exam">
                {exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <select value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="Class">
                {ref.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Learning area">
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            {learners.length === 0 && <p>No learners in this class.</p>}
            {learners.map((l) => (
              <div key={l.id} className="row" style={{ gap: '0.8rem', alignItems: 'center', marginBottom: '0.3rem' }}>
                <span style={{ minWidth: '14rem' }}>{l.name} <span className="mono">{l.adm}</span></span>
                <input
                  type="number" min="0" max="100" placeholder="–" style={{ width: '5rem' }}
                  value={values[l.id] ?? ''} aria-label={`${l.name} mark`}
                  onChange={(e) => setValues({ ...values, [l.id]: e.target.value })}
                />
              </div>
            ))}
            {learners.length > 0 && (
              <button className="btn btn-ink btn-sm" style={{ marginTop: '0.6rem' }} onClick={save} disabled={busy}>
                Save exam marks
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
