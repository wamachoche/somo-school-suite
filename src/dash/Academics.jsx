import { useState } from 'react';
import { useStore, allSubjects, marksFor } from '../lib/store.jsx';
import { CLASSES, TERMS, classById, gradeOf, CBE_LABEL, cbeGrade, kcseGrade } from '../lib/seed.js';
import { PageHead, GradeBadge, Empty } from './ui.jsx';

export default function Academics() {
  const { data, addArea, removeArea, setMark } = useStore();
  const [tab, setTab] = useState('marks');
  const [cls, setCls] = useState('g7');
  const [term, setTerm] = useState('Term 2');
  const [subject, setSubject] = useState('English');
  const [newArea, setNewArea] = useState('');
  const [toast, setToast] = useState('');

  const say = (msg) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2400);
  };

  const areas = allSubjects(data, cls);
  const activeSubject = areas.includes(subject) ? subject : areas[0];
  const info = classById(cls);
  const learners = data.learners
    .filter((l) => l.cls === cls)
    .sort((a, b) => a.name.localeCompare(b.name));

  const gradeFor = (pct) => gradeOf(info.curriculum, pct);

  const distribution = TERMS.reduce((acc, t) => {
    acc[t] = { EE: 0, ME: 0, AE: 0, BE: 0, A: 0, 'B+': 0, B: 0, C: 0, D: 0, E: 0, '–': 0 };
    return acc;
  }, {});
  learners.forEach((l) => {
    TERMS.forEach((t) => {
      const pct = data.assessments[`${l.id}|${activeSubject}`]?.[t];
      const g = gradeFor(pct);
      distribution[t][g] = (distribution[t][g] || 0) + 1;
    });
  });

  const marksThisTerm = learners
    .map((l) => data.assessments[`${l.id}|${activeSubject}`]?.[term])
    .filter((v) => v !== null && v !== undefined);
  const avg = marksThisTerm.length
    ? Math.round(marksThisTerm.reduce((s, v) => s + Number(v), 0) / marksThisTerm.length)
    : null;

  const addCustomArea = async (e) => {
    e.preventDefault();
    const name = newArea.trim();
    if (!name) return;
    if (areas.some((a) => a.toLowerCase() === name.toLowerCase())) {
      say('That learning area already exists in this class.');
      return;
    }
    const error = await addArea(cls, name);
    if (error) { say(error); return; }
    setNewArea('');
    say(`${name} added to ${info.name}.`);
  };

  return (
    <div className="page">
      <PageHead
        eyebrow={`${info.name} · ${info.curriculum}`}
        title="Academics"
        sub="Enter marks in the grid — Somo grades them as you type. Manage learning areas for this level too."
      />

      <div className="tabs no-print" style={{ maxWidth: 420, marginBottom: '1.2rem' }}>
        <button className={tab === 'marks' ? 'on' : ''} onClick={() => setTab('marks')}>Marks entry</button>
        <button className={tab === 'areas' ? 'on' : ''} onClick={() => setTab('areas')}>Learning areas</button>
      </div>

      {tab === 'marks' && (
        <>
          <div className="panel">
            <div className="panel-head">
              <div className="toolbar">
                <select value={cls} onChange={(e) => setCls(e.target.value)}>
                  {CLASSES.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} · {c.curriculum}</option>
                  ))}
                </select>
                <select value={activeSubject} onChange={(e) => setSubject(e.target.value)}>
                  {areas.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
                <select value={term} onChange={(e) => setTerm(e.target.value)}>
                  {TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <span className="label plain">
                {marksThisTerm.length}/{learners.length} marked · mean {avg ?? '–'}
                {avg !== null && ` · ${gradeFor(avg)}`}
              </span>
            </div>

            <div className="panel-body" style={{ paddingBottom: '0.4rem' }}>
              <p style={{ fontSize: '0.8rem', color: 'var(--muted)', marginBottom: '0.6rem' }}>
                Marks are out of 100 and save as you type. {info.curriculum === 'CBE'
                  ? 'CBE levels: EE 80+ · ME 65–79 · AE 50–64 · BE below 50.'
                  : '8-4-4 grades run from A (80+) to E (below 30).'}
              </p>
            </div>

            <div className="table-wrap">
              <div>
                <div className="mark-row head">
                  <span>Learner</span>
                  {TERMS.map((t) => <span key={t} style={{ textAlign: 'center' }}>{t}</span>)}
                  <span style={{ textAlign: 'center' }}>{term} grade</span>
                </div>
                {learners.length === 0 && <Empty>No learners in this class yet.</Empty>}
                {learners.map((l) => {
                  const t2 = data.assessments[`${l.id}|${activeSubject}`]?.[term];
                  return (
                    <div className="mark-row" key={l.id}>
                      <span style={{ fontSize: '0.88rem' }}>
                        {l.name}
                        <span className="mono" style={{ display: 'block', fontSize: '0.66rem' }}>{l.adm}</span>
                      </span>
                      {TERMS.map((t) => {
                        const value = data.assessments[`${l.id}|${activeSubject}`]?.[t];
                        return (
                          <input
                            key={t}
                            type="number"
                            min="0"
                            max="100"
                            value={value ?? ''}
                            placeholder="–"
                            aria-label={`${l.name} ${activeSubject} ${t}`}
                            onChange={(e) => {
                              const error = setMark(l.id, activeSubject, t, e.target.value);
                              if (error) say(error);
                            }}
                          />
                        );
                      })}
                      <span className="g-cell" style={{ textAlign: 'center' }}>
                        <GradeBadge grade={gradeFor(t2)} />
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>{activeSubject} · grade spread</h3>
              <span className="label plain">{info.curriculum === 'CBE' ? 'EE / ME / AE / BE' : 'A – E'}</span>
            </div>
            <div className="panel-body">
              <div className="grid-2even">
                {TERMS.map((t) => (
                  <div key={t}>
                    <b style={{ fontSize: '0.85rem' }}>{t}</b>
                    <div style={{ marginTop: '0.4rem', display: 'grid', gap: '0.3rem' }}>
                      {Object.entries(distribution[t])
                        .filter(([g, n]) => n > 0 && g !== '–')
                        .map(([g, n]) => (
                          <div key={g} className="row" style={{ gap: '0.5rem' }}>
                            <span style={{ width: 40 }}><GradeBadge grade={g} /></span>
                            <span className="prog grow"><i style={{ width: `${(n / learners.length) * 100}%` }} /></span>
                            <span className="mono" style={{ fontSize: '0.7rem', width: 24, textAlign: 'right' }}>{n}</span>
                          </div>
                        ))}
                      {Object.values(distribution[t]).every((n) => !n) && (
                        <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>No marks yet</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'areas' && (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-head">
              <h3>{info.name} learning areas</h3>
              <span className="badge plain">{areas.length} areas</span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Learning area</th>
                    <th>Source</th>
                    <th style={{ textAlign: 'right' }}>Manage</th>
                  </tr>
                </thead>
                <tbody>
                  {areas.map((a, i) => {
                    const custom = (data.extraAreas?.[cls] || []).includes(a);
                    return (
                      <tr key={a}>
                        <td className="mono" data-label="Number">{String(i + 1).padStart(2, '0')}</td>
                        <td data-label="Learning area">{a}</td>
                        <td data-label="Source">
                          <span className={`badge ${custom ? 'warn' : 'plain'}`}>
                            {custom ? 'School-added' : 'Standard'}
                          </span>
                        </td>
                        <td data-label="Manage">
                          <div className="actions">
                            {custom && (
                              <button
                                className="btn btn-sm btn-danger"
                                onClick={async () => {
                                  const error = await removeArea(cls, a);
                                  if (error) { say(error); return; }
                                  say(`${a} removed.`);
                                }}
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <div className="panel">
              <div className="panel-head"><h3>Add a learning area</h3></div>
              <div className="panel-body">
                <form onSubmit={addCustomArea}>
                  <div className="field">
                    <label htmlFor="new-area">Name</label>
                    <input
                      id="new-area"
                      value={newArea}
                      onChange={(e) => setNewArea(e.target.value)}
                      placeholder="e.g. Music, French, Home Science"
                    />
                  </div>
                  <button className="btn btn-ink btn-block" type="submit">+ Add to {info.name}</button>
                </form>
                <p style={{ fontSize: '0.78rem', color: 'var(--muted)', marginTop: '0.8rem' }}>
                  School-added areas get their own marks columns and appear on
                  report cards right away. The standard list follows the
                  {info.curriculum === 'CBE' ? ' CBE junior curriculum' : ' 8-4-4 syllabus'}.
                </p>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Other classes</h3></div>
              <div className="panel-body">
                <div className="toolbar">
                  {CLASSES.map((c) => (
                    <button
                      key={c.id}
                      className={`chip-link ${cls === c.id ? 'on' : ''}`}
                      onClick={() => setCls(c.id)}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>How grading works</h3></div>
              <div className="panel-body" style={{ fontSize: '0.84rem', color: 'var(--ink-2)' }}>
                <p style={{ marginBottom: '0.6rem' }}>
                  <b>CBE:</b> EE is 80 and above, ME is 65–79, AE is 50–64, BE is
                  below 50.
                </p>
                <p>
                  <b>8-4-4:</b> A 80+, A- 75+, B+ 70+, B 65+, B- 60+, C+ 55+, C
                  50+, C- 45+, D+ 40+, D 35+, D- 30+, E below 30.
                </p>
                <p style={{ marginTop: '0.6rem', color: 'var(--muted)' }}>
                  A class mean example now: {avg ?? '–'} → {avg !== null ? (info.curriculum === 'CBE' ? CBE_LABEL[cbeGrade(avg)] : kcseGrade(avg)) : 'no marks'}.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
