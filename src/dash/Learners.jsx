import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore, meanOf, marksFor, invoiceFor, balanceOf } from '../lib/store.jsx';
import { CLASSES, TERMS, classById, gradeOf, money, cbeGrade } from '../lib/seed.js';
import { PageHead, GradeBadge, Modal, Avatar, Empty } from './ui.jsx';

const TERM = 'Term 2';

const blank = { name: '', cls: 'g7', gender: 'F', guardian: '', phone: '' };

export default function Learners() {
  const { data, session, addLearner, updateLearner, deleteLearner } = useStore();
  const role = session?.role || 'admin';
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('all');
  const [modal, setModal] = useState(null); // {type:'add'|'edit'|'view', learner?}
  const [form, setForm] = useState(blank);
  const [toast, setToast] = useState('');

  const say = (msg) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2600);
  };

  const learners = useMemo(() => {
    let rows = data.learners;
    if (role === 'student' || role === 'parent') {
      rows = rows.filter((l) => l.id === session?.learnerId);
    }
    if (cls !== 'all') rows = rows.filter((l) => l.cls === cls);
    const needle = q.trim().toLowerCase();
    if (needle) {
      rows = rows.filter(
        (l) =>
          l.name.toLowerCase().includes(needle) ||
          l.adm.toLowerCase().includes(needle) ||
          l.guardian.toLowerCase().includes(needle)
      );
    }
    return [...rows].sort((a, b) => a.name.localeCompare(b.name));
  }, [data.learners, q, cls, role, session]);

  const openAdd = () => {
    setForm(blank);
    setModal({ type: 'add' });
  };

  const openEdit = (learner) => {
    setForm({
      name: learner.name,
      cls: learner.cls,
      gender: learner.gender,
      guardian: learner.guardian,
      phone: learner.phone,
    });
    setModal({ type: 'edit', learner });
  };

  const save = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    if (modal.type === 'add') {
      addLearner({ ...form, name: form.name.trim() });
      say('Learner added. Blank marks are ready in Academics.');
    } else {
      updateLearner(modal.learner.id, { ...form, name: form.name.trim() });
      say('Learner record updated.');
    }
    setModal(null);
  };

  const remove = (learner) => {
    if (window.confirm(`Remove ${learner.name} from the learner list? This also removes the fee invoice.`)) {
      deleteLearner(learner.id);
      setModal(null);
      say(`${learner.name} removed.`);
    }
  };

  const exportCsv = () => {
    const header = 'Admission,Name,Class,Gender,Guardian,Phone,Mean\n';
    const body = learners
      .map((l) => [l.adm, l.name, classById(l.cls).name, l.gender, l.guardian, l.phone, meanOf(data, l, TERM) ?? ''].join(','))
      .join('\n');
    const blob = new Blob([header + body], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'somo-learners.csv';
    a.click();
    URL.revokeObjectURL(url);
    say('Learner list exported as CSV.');
  };

  return (
    <div className="page">
      <PageHead
        eyebrow={`${data.learners.length} learner records`}
        title="Learners"
        sub="One record per learner: admission number, class, guardian and performance."
        actions={
          role === 'admin' ? (
            <>
              <button className="btn btn-sm" onClick={exportCsv}>Export CSV</button>
              <button className="btn btn-ink btn-sm" onClick={openAdd}>+ Add learner</button>
            </>
          ) : null
        }
      />

      <div className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <input
              className="input search"
              placeholder="Search name, admission no. or guardian"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select value={cls} onChange={(e) => setCls(e.target.value)}>
              <option value="all">All classes</option>
              {CLASSES.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <span className="label plain">{learners.length} shown</span>
        </div>

        <div className="table-wrap">
          {learners.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Admission</th>
                  <th>Class</th>
                  <th>Guardian</th>
                  <th>Mean (T2)</th>
                  <th>Fee balance</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {learners.map((l) => {
                  const c = classById(l.cls);
                  const m = meanOf(data, l, TERM);
                  const inv = invoiceFor(data, l.id);
                  const bal = balanceOf(inv);
                  return (
                    <tr key={l.id}>
                      <td>
                        <span className="person">
                          <Avatar name={l.name} small />
                          <span>
                            {l.name}
                            <span className="mono" style={{ display: 'block', fontWeight: 400 }}>
                              {l.gender === 'F' ? 'Girl' : 'Boy'} · joined {l.joined}
                            </span>
                          </span>
                        </span>
                      </td>
                      <td className="mono">{l.adm}</td>
                      <td>
                        <span className="badge plain">{c.name}</span>
                      </td>
                      <td>
                        {l.guardian}
                        <span className="mono" style={{ display: 'block' }}>{l.phone}</span>
                      </td>
                      <td>
                        {m === null ? (
                          <span className="mono">no marks</span>
                        ) : (
                          <span className="row" style={{ gap: '0.4rem' }}>
                            <b>{m}</b>
                            <GradeBadge grade={gradeOf(c.curriculum, m)} />
                          </span>
                        )}
                      </td>
                      <td>
                        {!inv ? (
                          <span className="badge plain">No invoice</span>
                        ) : bal > 0 ? (
                          <span className="badge warn">{money(bal)}</span>
                        ) : (
                          <span className="badge good">Cleared</span>
                        )}
                      </td>
                      <td>
                        <div className="actions">
                          <button className="btn btn-sm" onClick={() => setModal({ type: 'view', learner: l })}>
                            View
                          </button>
                          {role === 'admin' && (
                            <button className="btn btn-sm" onClick={() => openEdit(l)}>Edit</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty>No learner matches that search.</Empty>
          )}
        </div>
      </div>

      {role === 'admin' && (
        <p style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
          Add a learner here, then enter marks in <Link to="/app/academics" style={{ textDecoration: 'underline' }}>Academics</Link>.
          A new learner gets a blank fee invoice the first time a mark is saved.
        </p>
      )}

      {modal?.type === 'add' && (
        <Modal
          title="Add a learner"
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button className="btn btn-ink" form="learner-form" type="submit">Save learner</button>
            </>
          }
        >
          <form id="learner-form" onSubmit={save}>
            <div className="field">
              <label htmlFor="lname">Full name</label>
              <input id="lname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Zawadi Achieng" autoFocus />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="lcls">Class</label>
                <select id="lcls" value={form.cls} onChange={(e) => setForm({ ...form, cls: e.target.value })}>
                  {CLASSES.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} · {c.curriculum}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="lgender">Gender</label>
                <select id="lgender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="F">Girl</option>
                  <option value="M">Boy</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="lguardian">Guardian name</label>
                <input id="lguardian" value={form.guardian} onChange={(e) => setForm({ ...form, guardian: e.target.value })} placeholder="e.g. Mrs. Achieng" />
              </div>
              <div className="field">
                <label htmlFor="lphone">Guardian phone</label>
                <input id="lphone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="07xx xxx xxx" />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'edit' && (
        <Modal
          title={`Edit ${modal.learner.name}`}
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-danger" onClick={() => remove(modal.learner)}>Delete</button>
              <button className="btn btn-ink" form="learner-form-edit" type="submit">Save changes</button>
            </>
          }
        >
          <form id="learner-form-edit" onSubmit={save}>
            <div className="field">
              <label htmlFor="ename">Full name</label>
              <input id="ename" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="ecls">Class</label>
                <select id="ecls" value={form.cls} onChange={(e) => setForm({ ...form, cls: e.target.value })}>
                  {CLASSES.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} · {c.curriculum}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="egender">Gender</label>
                <select id="egender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="F">Girl</option>
                  <option value="M">Boy</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="eguardian">Guardian name</label>
                <input id="eguardian" value={form.guardian} onChange={(e) => setForm({ ...form, guardian: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="ephone">Guardian phone</label>
                <input id="ephone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
              Admission number {modal.learner.adm} stays the same.
            </p>
          </form>
        </Modal>
      )}

      {modal?.type === 'view' && <LearnerView learner={modal.learner} onClose={() => setModal(null)} />}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function LearnerView({ learner, onClose }) {
  const { data } = useStore();
  const cls = classById(learner.cls);
  const marks = marksFor(data, learner, TERM);
  const inv = invoiceFor(data, learner.id);
  return (
    <Modal title={learner.name} onClose={onClose} wide
      footer={
        <>
          <Link to="/app/reports" className="btn" onClick={onClose}>Open report card</Link>
          <button className="btn btn-ink" onClick={onClose}>Close</button>
        </>
      }
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
        <span className="row">
          <Avatar name={learner.name} />
          <div>
            <b>{cls.name} · {cls.curriculum}</b>
            <div className="mono" style={{ color: 'var(--muted)' }}>{learner.adm}</div>
          </div>
        </span>
        <span className={`badge ${inv && balanceOf(inv) > 0 ? 'warn' : 'good'}`}>
          {inv ? (balanceOf(inv) > 0 ? money(balanceOf(inv)) + ' balance' : 'Fees cleared') : 'No invoice'}
        </span>
      </div>

      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Learning area</th>
                {TERMS.map((t) => <th key={t}>{t}</th>)}
                <th>Grade</th>
              </tr>
            </thead>
            <tbody>
              {marks.map((m) => (
                <tr key={m.subject}>
                  <td>{m.subject}</td>
                  {TERMS.map((t) => (
                    <td key={t} className="mono">{data.assessments[`${learner.id}|${m.subject}`]?.[t] ?? '–'}</td>
                  ))}
                  <td><GradeBadge grade={m.grade} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="split-kpi">
        <div><b>{learner.guardian}</b><span>Guardian</span></div>
        <div><b>{learner.phone}</b><span>Phone</span></div>
        <div><b>{classById(learner.cls).name}</b><span>Class</span></div>
        <div><b>{meanOf(data, learner, TERM) ?? '–'}</b><span>Term 2 mean</span></div>
        <div><b>{cbeGrade(meanOf(data, learner, TERM))}</b><span>CBE level</span></div>
      </div>
    </Modal>
  );
}
