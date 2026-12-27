import { useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { CLASSES, classById } from '../lib/seed.js';
import { PageHead, Modal, Avatar, Empty } from './ui.jsx';

const AUDIENCES = ['All', 'Learners & Parents', 'Parents', 'Teachers'];

import NoticeSend from './NoticeSend.jsx';
export default function People() {
  const { data, session, addTeacher, deleteTeacher, addAnnouncement, deleteAnnouncement } = useStore();
  const role = session?.role || 'admin';
  const isAdmin = role === 'admin';
  const [tab, setTab] = useState(isAdmin ? 'staff' : 'notices');
  const [teacherModal, setTeacherModal] = useState(false);
  const [tForm, setTForm] = useState({ name: '', role: 'Subject Teacher', subjects: '', classes: [] });
  const [aForm, setAForm] = useState({ title: '', body: '', audience: 'All' });
  const [toast, setToast] = useState('');

  const say = (m) => {
    setToast(m);
    window.setTimeout(() => setToast(''), 2400);
  };

  const saveTeacher = (e) => {
    e.preventDefault();
    if (!tForm.name.trim()) return;
    addTeacher({
      name: tForm.name.trim(),
      role: tForm.role,
      subjects: tForm.subjects.split(',').map((s) => s.trim()).filter(Boolean),
      classes: tForm.classes,
    });
    setTeacherModal(false);
    setTForm({ name: '', role: 'Subject Teacher', subjects: '', classes: [] });
    say('Teacher added to the staff list.');
  };

  const postNotice = async (e) => {
    e.preventDefault();
    if (!aForm.title.trim() || !aForm.body.trim()) return;
    const error = await addAnnouncement({ ...aForm, title: aForm.title.trim(), body: aForm.body.trim() });
    if (error) { say(error); return; }
    setAForm({ title: '', body: '', audience: 'All' });
    say('Announcement posted.');
  };

  return (
    <div className="page">
      <PageHead
        eyebrow={isAdmin ? 'Staff and the notice board' : 'Notice board'}
        title={isAdmin ? 'Staff & notices' : 'Notices'}
        sub={isAdmin
          ? 'Keep the teacher list tidy and post the messages that parents and learners see first.'
          : 'School announcements for your class and the whole school.'}
        actions={isAdmin ? <button className="btn btn-ink btn-sm" onClick={() => setTeacherModal(true)}>+ Add teacher</button> : null}
      />

      {isAdmin && (
        <div className="tabs no-print" style={{ maxWidth: 420, marginBottom: '1.2rem' }}>
          <button className={tab === 'staff' ? 'on' : ''} onClick={() => setTab('staff')}>Teachers</button>
          <button className={tab === 'notices' ? 'on' : ''} onClick={() => setTab('notices')}>Notices</button>
        </div>
      )}

      {tab === 'staff' && isAdmin && (
        <div className="panel">
          <div className="panel-head">
            <h3>Teaching staff</h3>
            <span className="label plain">{data.teachers.length} teachers</span>
          </div>
          <div className="table-wrap">
            {data.teachers.length ? (
              <table className="table">
                <thead>
                  <tr>
                    <th>Teacher</th>
                    <th>Role</th>
                    <th>Classes</th>
                    <th>Subjects</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.teachers.map((t) => (
                    <tr key={t.id}>
                      <td data-label="Teacher">
                        <span className="person">
                          <Avatar name={t.name} small />
                          {t.name}
                        </span>
                      </td>
                      <td data-label="Role"><span className={`badge ${t.role === 'Class Teacher' ? 'good' : 'plain'}`}>{t.role}</span></td>
                      <td className="mono" data-label="Classes">{t.classes.map((c) => classById(c).name).join(', ') || '–'}</td>
                      <td data-label="Subjects">{t.subjects.join(', ') || '–'}</td>
                      <td data-label="Actions">
                        <div className="actions">
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => {
                              deleteTeacher(t.id);
                              say(`${t.name} removed.`);
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>No teachers yet.</Empty>
            )}
          </div>
        </div>
      )}

      {tab === 'notices' && (
        <div className="grid-2">
          <div className="panel">
            <div className="panel-head">
              <h3>Posted notices</h3>
              <span className="label plain">{data.announcements.length} posts</span>
            </div>
            <div className="notice-list">
              {data.announcements.map((a) => (
                <div className="notice-item" key={a.id}>
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <b>{a.title}</b>
                    {isAdmin && (
                      <button
                        className="btn btn-sm btn-danger no-print"
                        onClick={async () => {
                          const _err = await deleteAnnouncement(a.id);
                          if (_err) { say(_err); return; }
                          say('Notice removed.');
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <p>{a.body}</p>
                  {isAdmin && <NoticeSend id={a.id} say={say} />}
                  <div className="meta">
                    <span>{a.date}</span>
                    <span className="badge plain">{a.audience}</span>
                  </div>
                </div>
              ))}
              {!data.announcements.length && <Empty>No notices posted.</Empty>}
            </div>
          </div>

          {isAdmin && (
            <div className="panel">
              <div className="panel-head"><h3>Post a new notice</h3></div>
              <div className="panel-body">
                <form onSubmit={postNotice}>
                  <div className="field">
                    <label htmlFor="ntitle">Title</label>
                    <input id="ntitle" value={aForm.title} onChange={(e) => setAForm({ ...aForm, title: e.target.value })} placeholder="e.g. PTA meeting on Friday" />
                  </div>
                  <div className="field">
                    <label htmlFor="nbody">Message</label>
                    <textarea id="nbody" value={aForm.body} onChange={(e) => setAForm({ ...aForm, body: e.target.value })} placeholder="Short and clear. Say what, when and where." />
                  </div>
                  <div className="field">
                    <label htmlFor="naud">Audience</label>
                    <select id="naud" value={aForm.audience} onChange={(e) => setAForm({ ...aForm, audience: e.target.value })}>
                      {AUDIENCES.map((a) => <option key={a}>{a}</option>)}
                    </select>
                  </div>
                  <button className="btn btn-ink btn-block" type="submit">Post notice</button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {teacherModal && (
        <Modal
          title="Add a teacher"
          onClose={() => setTeacherModal(false)}
          footer={
            <>
              <button className="btn" onClick={() => setTeacherModal(false)}>Cancel</button>
              <button className="btn btn-ink" type="submit" form="teacher-form">Save teacher</button>
            </>
          }
        >
          <form id="teacher-form" onSubmit={saveTeacher}>
            <div className="field">
              <label htmlFor="tname">Full name</label>
              <input id="tname" value={tForm.name} onChange={(e) => setTForm({ ...tForm, name: e.target.value })} placeholder="e.g. Jane Wairimu" autoFocus />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="trole">Role</label>
                <select id="trole" value={tForm.role} onChange={(e) => setTForm({ ...tForm, role: e.target.value })}>
                  <option>Class Teacher</option>
                  <option>Subject Teacher</option>
                  <option>Deputy Principal</option>
                  <option>Head Teacher</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="tsub">Subjects (comma separated)</label>
                <input id="tsub" value={tForm.subjects} onChange={(e) => setTForm({ ...tForm, subjects: e.target.value })} placeholder="Mathematics, Physics" />
              </div>
            </div>
            <div className="field">
              <label>Classes</label>
              <div className="row" style={{ gap: '0.4rem' }}>
                {CLASSES.map((c) => {
                  const on = tForm.classes.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      className={`chip-link ${on ? 'on' : ''}`}
                      onClick={() =>
                        setTForm({
                          ...tForm,
                          classes: on ? tForm.classes.filter((x) => x !== c.id) : [...tForm.classes, c.id],
                        })
                      }
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </Modal>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
