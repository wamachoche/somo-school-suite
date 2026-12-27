import { useMemo, useState } from 'react';
import { useStore, meanOf, marksFor, invoiceFor, balanceOf, paidOf } from '../lib/store.jsx';
import { CLASSES, TERMS, classById, money, gradeOf, CBE_LABEL } from '../lib/seed.js';
import { PageHead, GradeBadge, NoLearner } from './ui.jsx';
import { activeTerm } from '../lib/rules.js';

export default function Reports() {
  const { data, session } = useStore();
  const role = session?.role || 'admin';
  const personal = role === 'student' || role === 'parent';

  const first = data.learners.find((l) => l.id === session?.learnerId) || data.learners[0];
  const [cls, setCls] = useState(first?.cls || 'g7');
  const [term, setTerm] = useState(activeTerm(data.school.term));
  const [learnerId, setLearnerId] = useState(first?.id);
  const [bulk, setBulk] = useState(false);

  const classLearners = useMemo(
    () => data.learners.filter((l) => l.cls === cls && l.active !== false),
    [data.learners, cls]
  );

  const ranked = useMemo(() => {
    return [...classLearners]
      .map((l) => ({ id: l.id, mean: meanOf(data, l, term) }))
      .filter((l) => l.mean !== null)
      .sort((a, b) => b.mean - a.mean);
  }, [classLearners, data, term]);

  const selected = data.learners.find((l) => l.id === learnerId) || classLearners[0] || first;
  const list = bulk ? classLearners : [selected];
  const safeList = list.filter(Boolean);

  if (personal) {
    if (!first) return <NoLearner />;
    return (
      <div className="page">
        <PageHead
          eyebrow="Report card"
          title={`${first.name} · ${classById(first.cls).name}`}
          sub={`${data.school.term}. Marks and grades are read-only. Use Print to save a copy as a PDF.`}
          actions={<button className="btn btn-ink btn-sm" onClick={() => window.print()}>Print / save PDF</button>}
        />
        <ReportSheet learner={first} term={term} position={null} outOf={null} />
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead
        eyebrow="One page per learner"
        title="Report cards"
        sub="Pick a term and a learner, or print the whole class in one go."
        actions={
          <>
            <button className="btn btn-sm" onClick={() => setBulk((v) => !v)}>
              {bulk ? 'Single learner' : 'Whole class'}
            </button>
            <button className="btn btn-ink btn-sm" onClick={() => window.print()}>
              Print {bulk ? `${safeList.length} reports` : 'report card'}
            </button>
          </>
        }
      />

      <div className="panel no-print">
        <div className="panel-head">
          <div className="toolbar">
            <select value={cls} onChange={(e) => { setCls(e.target.value); setLearnerId(''); }}>
              {CLASSES.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select value={term} onChange={(e) => setTerm(e.target.value)}>
              {TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {!bulk && (
              <select value={learnerId || ''} onChange={(e) => setLearnerId(e.target.value)}>
                {classLearners.map((l) => (
                  <option key={l.id} value={l.id}>{l.name} · {l.adm}</option>
                ))}
              </select>
            )}
          </div>
          <span className="label plain">
            {bulk ? `${safeList.length} reports queued` : '1 report'} · {term}
          </span>
        </div>
      </div>

      {safeList.length === 0 && (
        <div className="panel"><div className="empty p-4">No learners in this class.</div></div>
      )}

      {safeList.map((l, i) => {
        const pos = ranked.findIndex((r) => r.id === l.id);
        return (
          <div key={l.id} style={bulk && i < safeList.length - 1 ? { breakAfter: 'page', marginBottom: '1.6rem' } : undefined}>
            <ReportSheet
              learner={l}
              term={term}
              position={pos >= 0 ? pos + 1 : null}
              outOf={ranked.length}
            />
          </div>
        );
      })}
    </div>
  );
}

function ReportSheet({ learner, term, position, outOf }) {
  const { data } = useStore();
  const cls = classById(learner.cls);
  const rows = marksFor(data, learner, term);
  const mean = meanOf(data, learner, term);
  const invoice = invoiceFor(data, learner.id);
  const balance = balanceOf(invoice);
  const grade = mean === null ? '–' : gradeOf(cls.curriculum, mean);

  return (
    <div className="report-sheet" style={{ marginBottom: '1.4rem' }}>
      <div className="rc-head">
        <div className="row">
          <div className="rc-logo">{data.school.logo}</div>
          <div>
            <h2>{data.school.name}</h2>
            <div style={{ fontFamily: 'var(--mono)', fontSize: '0.66rem', letterSpacing: '0.08em', color: 'var(--muted)', textTransform: 'uppercase' }}>
              {data.school.motto} · {data.school.county} · {data.school.code}
            </div>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="label plain" style={{ marginBottom: '0.3rem' }}>Report card</div>
          <b style={{ display: 'block', fontFamily: 'var(--serif)', fontSize: '1.05rem' }}>{term} · 2026</b>
        </div>
      </div>

      <div className="rc-meta">
        <div><span>Learner</span><b>{learner.name}</b></div>
        <div><span>Admission</span><b>{learner.adm}</b></div>
        <div><span>Class</span><b>{cls.name} · {cls.curriculum}</b></div>
        <div><span>Guardian</span><b>{learner.guardian}</b></div>
      </div>

      <table className="rc-table">
        <thead>
          <tr>
            <th>Learning area</th>
            {TERMS.map((t) => <th key={t} style={{ textAlign: 'center' }}>{t}</th>)}
            <th style={{ textAlign: 'center' }}>Level</th>
            <th style={{ textAlign: 'center' }}>Trend</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const marks = TERMS.map((t) => data.assessments[`${learner.id}|${r.subject}`]?.[t]);
            const valid = marks.filter((m) => m !== null && m !== undefined);
            const change = valid.length > 1 ? Number(valid[valid.length - 1]) - Number(valid[0]) : 0;
            return (
              <tr key={r.subject}>
                <td>{r.subject}</td>
                {marks.map((m, i) => <td key={i} className="num">{m ?? '–'}</td>)}
                <td className="num">{r.grade}</td>
                <td className="num" style={{ color: change > 0 ? 'var(--olive)' : change < 0 ? 'var(--coral-dark)' : 'var(--muted)' }}>
                  {change > 0 ? `↑${change}` : change < 0 ? `↓${Math.abs(change)}` : '–'}
                </td>
              </tr>
            );
          })}
          <tr>
            <td><b>Mean score</b></td>
            <td colSpan={4} className="num"><b>{mean ?? '–'}</b></td>
            <td className="num"><GradeBadge grade={grade} /></td>
          </tr>
        </tbody>
      </table>

      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: '1.4rem' }}>
        <div className="split-kpi">
          <div><b>{mean ?? '–'}</b><span>Mean score</span></div>
          <div><b>{grade}</b><span>{cls.curriculum === 'CBE' ? 'CBE level' : 'Grade'}</span></div>
          <div><b>{position ? `${position}/${outOf}` : '–'}</b><span>Class position</span></div>
          <div><b>{invoice ? money(balance) : '–'}</b><span>Fee balance</span></div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '0.78rem', color: 'var(--muted)', maxWidth: 240 }}>
          {cls.curriculum === 'CBE'
            ? `EE = ${CBE_LABEL.EE}. ME = ${CBE_LABEL.ME}. AE = ${CBE_LABEL.AE}. BE = ${CBE_LABEL.BE}.`
            : '8-4-4 mean grade is calculated from the recorded marks for this term.'}
          {invoice && (
            <div style={{ marginTop: '0.4rem' }}>
              Paid {money(paidOf(invoice))} of {money(invoice.total)}.
            </div>
          )}
        </div>
      </div>

      <div className="rc-foot">
        <div className="rc-sign">Class teacher</div>
        <div className="rc-sign">Head teacher</div>
        <div className="rc-sign">Parent / guardian</div>
      </div>
      <p style={{ marginTop: '0.8rem', fontSize: '0.68rem', color: 'var(--muted)', fontFamily: 'var(--mono)' }}>
        Generated by Somo · {data.school.name} · {term}, 2026. Marks are final unless the school office corrects them.
      </p>
    </div>
  );
}
