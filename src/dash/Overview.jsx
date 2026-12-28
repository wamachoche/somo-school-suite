import { Link } from 'react-router-dom';
import { useStore, meanOf, marksFor, invoiceFor, balanceOf, paidOf, collectionRate } from '../lib/store.jsx';
import {
  CLASSES, TERMS, classById, money, cbeGrade, gradeOf, CBE_LABEL,
} from '../lib/seed.js';
import { PageHead, StatCard, GradeBadge, Avatar, BarChart, Donut, Empty, NoLearner } from './ui.jsx';
import { activeTerm, greeting, can } from '../lib/rules.js';
import { allowedItems } from './Dashboard.jsx';

function schoolMean(learners, data, term) {
  const vals = learners
    .map((l) => meanOf(data, l, term))
    .filter((v) => v !== null);
  if (!vals.length) return null;
  return Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
}

export default function Overview() {
  const { data, session, learnersFor, grantedAreas } = useStore();
  const role = session?.role || 'admin';
  const mine = role === 'student' || role === 'parent'
    ? data.learners.find((l) => l.id === session?.learnerId) || data.learners[0]
    : null;

  if (role === 'student' || role === 'parent') {
    return <PersonalOverview learner={mine} role={role} />;
  }

  const learners = learnersFor(role);
  // Each role sees the parts of the school that are theirs, and nothing else.
  const showFees = can(role, 'fees');
  const showAcademic = can(role, 'academics');
  const quickLinks = allowedItems(role, grantedAreas).filter((n) => n.to !== '/app');
  const term = activeTerm(data.school.term);
  const mean = schoolMean(learners, data, term);
  // Compare with the real Term 1 marks, not a made-up copy.
  const prevMean = term === 'Term 1' ? null : schoolMean(learners, data, 'Term 1');
  const girls = learners.filter((l) => l.gender === 'F').length;
  const boys = learners.filter((l) => l.gender === 'M').length;
  const rate = collectionRate(data);
  const expected = data.invoices.reduce((s, i) => s + i.total, 0);
  const paid = data.invoices.reduce((s, i) => s + paidOf(i), 0);
  const outstanding = expected - paid;

  const classData = CLASSES.map((c) => {
    const rows = learners.filter((l) => l.cls === c.id);
    const m = rows.length
      ? Math.round(rows.map((l) => meanOf(data, l, term) || 0).reduce((s, v) => s + v, 0) / rows.length)
      : 0;
    return { label: c.name.replace('Grade ', 'G').replace('Form ', 'F'), value: m, display: String(m) };
  });

  const ranked = learners
    .map((l) => ({ ...l, m: meanOf(data, l, term) }))
    .filter((l) => l.m !== null)
    .sort((a, b) => b.m - a.m)
    .slice(0, 6);

  return (
    <div className="page">
      <PageHead
        eyebrow={`${data.school.term} · live dashboard`}
        title={`${greeting()}, ${data.school.name.split(' ')[0]}.`}
        sub={showAcademic && showFees
          ? 'Here is the school at a glance: performance, money and the notices that need a reminder.'
          : showAcademic
            ? (role === 'teacher' ? 'Your classes at a glance, and the notices for you.' : 'Learners and performance at a glance, with the notices for you.')
            : showFees
              ? 'Fees and payments at a glance, with the notices for you.'
              : 'Your workspace and the notices for you.'}
        actions={
          <>
            {showAcademic && <Link to="/app/academics" className="btn btn-sm">Enter marks</Link>}
            {showAcademic && <Link to="/app/reports" className="btn btn-ink btn-sm">Print reports</Link>}
            {!showAcademic && showFees && <Link to="/app/fees" className="btn btn-ink btn-sm">Open fees</Link>}
          </>
        }
      />

      {role === 'teacher' && (
        <div className="role-banner">
          <b>Teacher view.</b> You see the classes you are assigned to. You can enter
          marks and print report cards for them. Ask the school admin if a class is
          missing.
        </div>
      )}

      <div className="kpi-grid">
        {showAcademic && <StatCard label={role === 'teacher' ? 'Your learners' : 'Learners'} value={learners.length} delta={`${girls} girls · ${boys} boys`} icon="02" />}
        {showAcademic && (
          <StatCard
            label={role === 'teacher' ? 'Your classes mean' : 'School mean'}
            value={mean === null ? '–' : `${mean}/100`}
            delta={mean !== null && prevMean !== null ? `${mean >= prevMean ? '+' : ''}${mean - prevMean} vs Term 1` : `${term} marks`}
            down={mean !== null && prevMean !== null && mean < prevMean}
            icon="03"
          />
        )}
        {showFees && <StatCard label="Fees collected" value={`${rate}%`} delta={`${money(paid)} received`} icon="05" />}
        {showFees && <StatCard label="Outstanding" value={money(outstanding)} delta="Across all invoices" down icon="!" />}
      </div>

      {!showAcademic && !showFees && (
        <div className="panel">
          <div className="panel-head"><h3>Your workspace</h3></div>
          <div className="panel-body row" style={{ flexWrap: 'wrap', gap: '0.6rem' }}>
            {quickLinks.map((n) => (
              <Link key={n.to} to={n.to} className="btn btn-sm">{n.label}</Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid-2">
        {showAcademic && <div className="panel">
          <div className="panel-head">
            <h3>Mean score by class</h3>
            <span className="label plain">{term} · out of 100</span>
          </div>
          <div className="panel-body">
            <BarChart data={classData} />
            <p style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.4rem' }}>
              Marks below 50 need a subject review before the end-term exam.
            </p>
          </div>
        </div>}

        {showFees && <div className="panel">
          <div className="panel-head">
            <h3>Fee collection</h3>
            <Link to="/app/fees" className="label plain">Open fees →</Link>
          </div>
          <div className="panel-body">
            <div className="row" style={{ justifyContent: 'space-around', gap: '1.4rem' }}>
              <Donut value={rate} label="collected" />
              <div className="split-kpi" style={{ flexDirection: 'column', gap: '0.9rem' }}>
                <div>
                  <b>{money(expected)}</b>
                  <span>Invoiced</span>
                </div>
                <div>
                  <b>{money(paid)}</b>
                  <span>Paid</span>
                </div>
                <div>
                  <b>{money(outstanding)}</b>
                  <span>Balance</span>
                </div>
              </div>
            </div>
            <Link to="/app/fees" className="btn btn-sm btn-block" style={{ marginTop: '1rem' }}>
              Record a payment
            </Link>
          </div>
        </div>}
      </div>

      <div className="grid-2even">
        {showAcademic && <div className="panel">
          <div className="panel-head">
            <h3>Top learners · {term}</h3>
            <Link to="/app/learners" className="label plain">All learners →</Link>
          </div>
          <div className="table-wrap">
            {ranked.length ? (
              <table className="table">
                <thead>
                  <tr>
                    <th>Learner</th>
                    <th>Class</th>
                    <th>Mean</th>
                    <th>Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((l) => (
                    <tr key={l.id}>
                      <td data-label="Learner">
                        <span className="person">
                          <Avatar name={l.name} small />
                          {l.name}
                        </span>
                      </td>
                      <td className="mono" data-label="Class">{classById(l.cls).name}</td>
                      <td data-label="Mean"><b>{l.m}</b></td>
                      <td data-label="Grade">
                        <GradeBadge grade={classById(l.cls).curriculum === 'CBE' ? cbeGrade(l.m) : gradeOf('8-4-4', l.m)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>No marks entered yet. Open Academics to start.</Empty>
            )}
          </div>
        </div>}

        <div className="panel">
          <div className="panel-head">
            <h3>Notices</h3>
            <Link to="/app/people" className="label plain">{role === 'admin' || role === 'school_admin' || role === 'super_admin' ? 'Manage →' : 'All notices →'}</Link>
          </div>
          <div className="notice-list">
            {data.announcements.filter((a) => a.audience !== 'Parents').slice(0, 3).map((a) => (
              <div className="notice-item" key={a.id}>
                <b>{a.title}</b>
                <p>{a.body}</p>
                <div className="meta">
                  <span>{a.date}</span>
                  <span className="badge plain">{a.audience}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// A personal dashboard for a learner or a parent.
function PersonalOverview({ learner, role }) {
  const { data } = useStore();
  if (!learner) return <NoLearner />;
  const TERM = activeTerm(data.school.term);
  const cls = classById(learner.cls);
  const rows = marksFor(data, learner, TERM);
  const marked = rows.filter((r) => r.pct !== null);
  const mean = marked.length
    ? Math.round(marked.reduce((s, r) => s + Number(r.pct), 0) / marked.length)
    : null;
  const best = [...marked].sort((a, b) => b.pct - a.pct)[0];
  const invoice = invoiceFor(data, learner.id);
  const balance = balanceOf(invoice);

  return (
    <div className="page">
      <PageHead
        eyebrow={`${cls.name} · ${learner.adm}`}
        title={role === 'parent' ? `${learner.name}’s progress` : `Hello, ${learner.name.split(' ')[0]}.`}
        sub={`${data.school.term} · guardian ${learner.guardian} · ${learner.phone}`}
        actions={<Link to="/app/reports" className="btn btn-ink btn-sm">View report card</Link>}
      />

      <div className="role-banner">
        <b>You are viewing as {role === 'parent' ? 'a parent' : 'a learner'}.</b>
        You see results and fees for one learner only. Marks are read-only.
      </div>

      <div className="kpi-grid">
        <StatCard label="Term mean" value={mean === null ? '–' : `${mean}/100`} delta={mean !== null ? cbeGrade(mean) + ' · ' + CBE_LABEL[cbeGrade(mean)] : 'No marks yet'} icon="03" />
        <StatCard label="Subjects marked" value={`${marked.length}/${rows.length}`} delta={TERM} icon="02" />
        <StatCard label="Best subject" value={best ? best.subject : '–'} delta={best ? `${best.pct} · ${best.grade}` : 'Waiting for marks'} icon="★" />
        <StatCard label="Fee balance" value={balance ? money(balance) : 'Cleared'} delta={invoice ? `Invoiced ${money(invoice.total)}` : 'No invoice'} down={balance > 0} icon="05" />
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-head">
            <h3>{TERM} marks</h3>
            <GradeBadge grade={mean !== null ? cbeGrade(mean) : '–'} />
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Learning area</th>
                  <th>Mark</th>
                  <th>Grade</th>
                  <th>Term 1</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const prev = data.assessments[`${learner.id}|${r.subject}`]?.['Term 1'];
                  return (
                    <tr key={r.subject}>
                      <td data-label="Learning area">{r.subject}</td>
                      <td data-label="Mark"><b>{r.pct ?? '–'}</b></td>
                      <td data-label="Grade"><GradeBadge grade={r.grade} /></td>
                      <td className="mono" data-label="Term 1">{prev ?? '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <div className="panel">
            <div className="panel-head">
              <h3>Fees</h3>
              <Link to="/app/fees" className="label plain">{role === 'parent' ? 'Statement →' : ''}</Link>
            </div>
            <div className="panel-body">
              {invoice ? (
                <>
                  <div className="split-kpi">
                    <div><b>{money(invoice.total)}</b><span>Invoiced</span></div>
                    <div><b>{money(paidOf(invoice))}</b><span>Paid</span></div>
                    <div><b>{money(balance)}</b><span>Balance</span></div>
                  </div>
                  <div className="prog" style={{ marginTop: '1rem' }}>
                    <i style={{ width: `${Math.min(100, Math.round((paidOf(invoice) / invoice.total) * 100))}%` }} />
                  </div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.5rem' }}>
                    {invoice.term} · {invoice.payments.length} payment{invoice.payments.length === 1 ? '' : 's'} recorded
                  </p>
                </>
              ) : (
                <Empty>No invoice for this term.</Empty>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h3>Notices</h3></div>
            <div className="notice-list">
              {data.announcements
                .filter((a) => a.audience !== 'Parents' || role === 'parent')
                .slice(0, 2)
                .map((a) => (
                  <div className="notice-item" key={a.id}>
                    <b>{a.title}</b>
                    <p>{a.body}</p>
                    <div className="meta"><span>{a.date}</span></div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head"><h3>Mark trend · all subjects</h3></div>
        <div className="panel-body">
          <div className="row" style={{ alignItems: 'flex-end', gap: '0.6rem' }}>
            {rows.slice(0, 9).map((r) => {
              const pct = r.pct || 0;
              return (
                <div key={r.subject} style={{ flex: 1, textAlign: 'center', minWidth: 40 }}>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: '0.62rem', marginBottom: '0.25rem', color: 'var(--muted)' }}>
                    {r.pct ?? '–'}
                  </div>
                  <div
                    style={{
                      height: 110,
                      display: 'flex',
                      alignItems: 'flex-end',
                      border: '1.5px solid var(--ink)',
                      background: 'var(--paper)',
                    }}
                    title={`${r.subject}: ${r.pct ?? '–'}`}
                  >
                    <span style={{ display: 'block', width: '100%', height: `${pct}%`, background: pct >= 65 ? 'var(--olive)' : pct >= 50 ? 'var(--gold)' : 'var(--coral)' }} />
                  </div>
                  <div style={{ fontFamily: 'var(--mono)', fontSize: '0.55rem', marginTop: '0.35rem', height: 26, overflow: 'hidden' }}>
                    {r.subject.split(' ')[0]}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
        Terms to date: {TERMS.join(' · ')}
      </p>
    </div>
  );
}

