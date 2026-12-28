import { useMemo, useState } from 'react';
import { useStore, meanOf, subjectMean, collectionRate, paidOf } from '../lib/store.jsx';
import { CLASSES, TERMS, classById, money, gradeOf } from '../lib/seed.js';
import { PageHead, StatCard, BarChart, TrendLine, Donut, GradeBadge } from './ui.jsx';
import { activeTerm } from '../lib/rules.js';

export default function Analytics() {
  const { data } = useStore();
  const [cls, setCls] = useState('g7');
  const [term, setTerm] = useState(activeTerm(data.school.term));
  // Learners who have left are not counted in school figures.
  const current = data.learners.filter((l) => l.active !== false);

  const classMeans = CLASSES.map((c) => {
    const rows = current.filter((l) => l.cls === c.id);
    const marked = rows.map((l) => meanOf(data, l, term)).filter((v) => v !== null);
    const value = marked.length ? Math.round(marked.reduce((s, v) => s + v, 0) / marked.length) : 0;
    return { label: c.name.replace('Grade ', 'G').replace('Form ', 'F'), value, display: String(value) };
  });

  const schoolMean = useMemo(() => {
    const vals = current.map((l) => meanOf(data, l, term)).filter((v) => v !== null);
    return vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : 0;
  }, [data, term]);

  const trend = TERMS.map((t) => {
    const vals = current.map((l) => meanOf(data, l, t)).filter((v) => v !== null);
    return vals.length ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : 0;
  });

  const info = classById(cls);
  // Build subject means from the class's learners (includes school-added areas).
  const subjects = useMemo(() => {
    const rows = current.filter((l) => l.cls === cls);
    const set = new Set();
    rows.forEach((l) => {
      Object.keys(data.assessments)
        .filter((k) => k.startsWith(`${l.id}|`))
        .forEach((k) => set.add(k.split('|')[1]));
    });
    return [...set];
  }, [data, cls]);

  const subjectMeans = subjects.map((s) => ({
    label: SHORT[s] || s.slice(0, 6),
    value: subjectMean(data, cls, s, term) ?? 0,
    display: String(subjectMean(data, cls, s, term) ?? '–'),
    color: (subjectMean(data, cls, s, term) ?? 0) >= 65 ? '#047857' : (subjectMean(data, cls, s, term) ?? 0) >= 50 ? '#fde047' : '#10b981',
  }));

  const enrolment = CLASSES.map((c) => ({
    label: c.name.replace('Grade ', 'G').replace('Form ', 'F'),
    value: current.filter((l) => l.cls === c.id).length,
    display: String(current.filter((l) => l.cls === c.id).length),
    color: c.curriculum === 'CBE' ? '#047857' : '#6d28d9',
  }));

  const rate = collectionRate(data);
  const worst = [...subjectMeans].sort((a, b) => a.value - b.value)[0];
  const topClass = [...classMeans].sort((a, b) => b.value - a.value)[0];
  const owing = data.learners.filter((l) => {
    const inv = data.invoices.find((i) => i.learnerId === l.id);
    return inv && inv.total - inv.payments.reduce((s, p) => s + p.amount, 0) > 0;
  }).length;

  return (
    <div className="page">
      <PageHead
        eyebrow="Numbers, not guesses"
        title="Analytics"
        sub="Performance by class and subject, plus the money picture. Use this before the staff meeting."
        actions={
          <select value={term} onChange={(e) => setTerm(e.target.value)}>
            {TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        }
      />

      <div className="kpi-grid">
        <StatCard label="School mean" value={`${schoolMean}/100`} delta={`${term} · ${current.length} learners`} icon="07" />
        <StatCard label="Top class" value={topClass?.label || '–'} delta={`mean ${topClass?.value ?? '–'}`} icon="★" />
        <StatCard label="Weakest subject" value={worst?.label || '–'} delta={`mean ${worst?.value ?? '–'}`} down icon="!" />
        <StatCard label="Fee collection" value={`${rate}%`} delta={`${owing} learners still owing`} icon="05" />
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h3>Mean score by class</h3>
            <span className="label plain">{term}</span>
          </div>
          <div className="panel-body">
            <BarChart data={classMeans} />
          </div>
        </div>

        <div className="panel">
          <div className="panel-head"><h3>Fee collection</h3></div>
          <div className="panel-body">
            <div className="row" style={{ justifyContent: 'space-around' }}>
              <Donut value={rate} label="collected" />
              <div className="split-kpi" style={{ flexDirection: 'column', gap: '0.8rem' }}>
                <div>
                  <b>{money(data.invoices.reduce((s, i) => s + i.total, 0))}</b>
                  <span>Invoiced</span>
                </div>
                <div>
                  <b>{money(data.invoices.reduce((s, i) => s + paidOf(i), 0))}</b>
                  <span>Collected</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2even">
        <div className="panel">
          <div className="panel-head">
            <div className="row">
              <h3>Subject means</h3>
              <select value={cls} onChange={(e) => setCls(e.target.value)} style={{ width: 'auto', fontSize: '0.8rem', padding: '0.3rem 0.5rem', border: '1.5px solid var(--ink)', background: 'var(--white)' }}>
                {CLASSES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <span className="label plain">{visualLabel(info.curriculum)}</span>
          </div>
          <div className="panel-body">
            {subjectMeans.length ? <BarChart data={subjectMeans} color="#047857" /> : <p className="empty">No marks for this class.</p>}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>School mean by term</h3>
            <span className="label plain">out of 100</span>
          </div>
          <div className="panel-body">
            <TrendLine points={trend} labels={TERMS.map((t) => t.replace('Term ', 'T'))} />
            <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: '0.6rem' }}>
              {trend[2] >= trend[0]
                ? 'Term 3 is holding above Term 1. Keep the revision plan.'
                : 'Term 3 has slipped below Term 1. Check the weakest subject above.'}
            </p>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>Enrolment by class</h3>
          <span className="label plain">{current.length} learners · {current.filter((l) => l.gender === 'F').length} girls · {current.filter((l) => l.gender === 'M').length} boys</span>
        </div>
        <div className="panel-body">
          <BarChart data={enrolment} />
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>Class snapshot · {term}</h3></div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Class</th>
                <th>Curriculum</th>
                <th>Learners</th>
                <th>Mean</th>
                <th>Grade</th>
                <th>Fees collected</th>
              </tr>
            </thead>
            <tbody>
              {CLASSES.map((c) => {
                const rows = current.filter((l) => l.cls === c.id);
                const marked = rows.map((l) => meanOf(data, l, term)).filter((v) => v !== null);
                const m = marked.length ? Math.round(marked.reduce((s, v) => s + v, 0) / marked.length) : null;
                const invs = data.invoices.filter((i) => rows.some((l) => l.id === i.learnerId));
                const invoiced = invs.reduce((s, i) => s + i.total, 0);
                const paid = invs.reduce((s, i) => s + paidOf(i), 0);
                return (
                  <tr key={c.id}>
                    <td data-label="Class"><b>{c.name}</b></td>
                    <td data-label="Curriculum"><span className="badge plain">{c.curriculum}</span></td>
                    <td data-label="Learners">{rows.length}</td>
                    <td data-label="Mean">{m ?? '–'}</td>
                    <td data-label="Grade">{m === null ? '–' : <GradeBadge grade={gradeOf(c.curriculum, m)} />}</td>
                    <td data-label="Fees collected">
                      <span className="row" style={{ gap: '0.5rem' }}>
                        <span className="prog" style={{ width: 70 }}>
                          <i style={{ width: `${invoiced ? Math.round((paid / invoiced) * 100) : 0}%` }} />
                        </span>
                        <span className="mono" style={{ fontSize: '0.7rem' }}>
                          {invoiced ? Math.round((paid / invoiced) * 100) : 0}%
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function visualLabel(curriculum) {
  return curriculum === 'CBE' ? 'CBE levels' : '8-4-4 grades';
}

const SHORT = {
  English: 'Eng',
  Kiswahili: 'Kis',
  Mathematics: 'Math',
  'Integrated Science': 'Science',
  'Social Studies': 'Social',
  'CRE / IRE': 'CRE',
  'Pre-Technical Studies': 'Pre-Tech',
  'Agriculture & Nutrition': 'Agric',
  'Creative Arts & Sports': 'Arts',
  Biology: 'Bio',
  Chemistry: 'Chem',
  Physics: 'Phys',
  'History & Government': 'History',
  Geography: 'Geo',
  CRE: 'CRE',
  'Business Studies': 'Business',
};
