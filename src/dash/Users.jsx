import { useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { ROLES } from '../lib/rules.js';
import { PageHead, Modal, Avatar, Empty } from './ui.jsx';
import { paginate } from '../lib/rules.js';
import Teaching from './Teaching.jsx';
import { useToast, useConfirm } from '../lib/ui.jsx';

const PAGE_SIZE = 10;

const ROLE_LABELS = {
  super_admin: 'Super admin',
  school_admin: 'School admin',
  admin: 'Admin',
  head_teacher: 'Head teacher',
  deputy_principal: 'Deputy principal',
  teacher: 'Teacher',
  accountant: 'Accountant',
  registrar: 'Registrar',
  librarian: 'Librarian',
  support_staff: 'Support staff',
  parent: 'Parent',
  student: 'Learner',
};

const blank = { email: '', password: '', name: '', role: 'teacher', learnerId: '' };

export default function Users() {
  const { data, session, addUser, inviteUser, resetUserPassword, updateUser, deleteUser } = useStore();
  const role = session?.role || 'admin';
  const canEdit = role === 'admin' || role === 'school_admin' || role === 'super_admin';
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(blank);
  const [formError, setFormError] = useState('');
  const [page, setPage] = useState(1);
  const say = useToast();
  const confirm = useConfirm();

  const learners = data.learners || [];

  const users = useMemo(() => {
    let rows = data.users || [];
    const needle = q.trim().toLowerCase();
    if (needle) {
      rows = rows.filter((u) =>
        (u.name || '').toLowerCase().includes(needle) ||
        (u.email || '').toLowerCase().includes(needle) ||
        (u.role || '').toLowerCase().includes(needle)
      );
    }
    return [...rows].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  }, [data.users, q]);

  const paged = paginate(users, page, PAGE_SIZE);

  const openAdd = () => { setForm(blank); setFormError(''); setModal({ type: 'add' }); };
  const openInvite = () => { setForm({ ...blank, password: '' }); setFormError(''); setModal({ type: 'invite' }); };

  const saveInvite = async (e) => {
    e.preventDefault();
    if (!form.email.trim()) { setFormError('Enter the email address.'); return; }
    if (!form.name.trim()) { setFormError('Enter the full name.'); return; }
    setFormError('');
    const err = await inviteUser({
      email: form.email.trim(),
      name: form.name.trim(),
      role: form.role,
      learnerId: form.learnerId || null,
    });
    if (err) { setFormError(err); return; }
    say('Invite sent by email.');
    setModal(null);
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.email.trim()) { setFormError('Enter the email address.'); return; }
    if (!form.password.trim()) { setFormError('Enter a password.'); return; }
    if (!form.name.trim()) { setFormError('Enter the full name.'); return; }
    setFormError('');
    const err = await addUser({
      email: form.email.trim(),
      password: form.password,
      name: form.name.trim(),
      role: form.role,
      learnerId: form.learnerId || null,
    });
    if (err) { setFormError(err); return; }
    say('User account created.');
    setModal(null);
  };

  const resetPw = async (u) => {
    const err = await resetUserPassword(u.id);
    if (err) { say(err); return; }
    say('Reset link sent by email.');
  };

  const remove = async (u) => {
    const ok = await confirm({
      title: `Disable ${u.name || u.email}?`,
      body: 'This person cannot sign in until you turn the account back on.',
      confirmLabel: 'Disable account',
      danger: true,
    });
    if (ok) {
      const err = await deleteUser(u.id);
      if (err) { say(err, 'error'); return; }
      say('User account disabled.');
    }
  };

  const toggleStatus = async (u) => {
    const next = u.status === 'active' ? 'disabled' : 'active';
    const err = await updateUser(u.id, { status: next });
    if (err) { say(err); return; }
    say(`User ${next}.`);
  };

  return (
    <div className="page">
      <PageHead
        eyebrow={`${(data.users || []).length} user accounts`}
        title="Users"
        sub="Create sign-in accounts and assign a role. Only school admins can manage users."
        actions={canEdit ? <span className="row"><button className="btn btn-sm" onClick={openInvite}>Invite by email</button><button className="btn btn-ink btn-sm" onClick={openAdd}>+ Add user</button></span> : null}
      />

      <div className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <input className="input search" placeholder="Search name, email or role"
              value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search users" />
          </div>
          <span className="label plain">{users.length} shown</span>
        </div>
        <div className="table-wrap">
          {users.length ? (
            <table className="table">
              <thead>
                <tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>Linked learner</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
              </thead>
              <tbody>
                {paged.rows.map((u) => (
                  <tr key={u.id}>
                    <td data-label="User">
                      <span className="person"><Avatar name={u.name || u.email} small />{u.name || u.email}</span>
                    </td>
                    <td className="mono" data-label="Email">{u.email}</td>
                    <td data-label="Role"><span className="badge plain">{ROLE_LABELS[u.role] || u.role}</span></td>
                    <td data-label="Status"><span className={`badge ${u.status === 'active' ? 'good' : 'plain'}`}>{u.status}</span></td>
                    <td data-label="Linked learner">{u.learnerName || '–'}</td>
                    <td data-label="Actions">
                      <div className="actions">
                        {canEdit && <button className="btn btn-sm" onClick={() => resetPw(u)}>Reset password</button>}
                        {canEdit && <button className="btn btn-sm" onClick={() => toggleStatus(u)}>{u.status === 'active' ? 'Disable' : 'Enable'}</button>}
                        {canEdit && <button className="btn btn-sm btn-danger" onClick={() => remove(u)}>Remove</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No user accounts yet.</Empty>
          )}
        </div>
        {paged.pages > 1 && (
          <div className="pager">
            <span>Page {paged.page} of {paged.pages} · {paged.total} users</span>
            <div className="pager-btns">
              <button className="btn btn-sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={paged.page === 1}>← Previous</button>
              <button className="btn btn-sm" onClick={() => setPage((p) => Math.min(paged.pages, p + 1))} disabled={paged.page === paged.pages}>Next →</button>
            </div>
          </div>
        )}
      </div>

      {modal?.type === 'add' && (
        <Modal title="Add user account" onClose={() => setModal(null)}
          footer={<><button className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-ink" form="user-form" type="submit">Create account</button></>}>
          <form id="user-form" onSubmit={save} noValidate>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <div className="form-grid">
              <div className="field"><label htmlFor="uemail">Email</label><input id="uemail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoFocus /></div>
              <div className="field"><label htmlFor="upass">Password</label><input id="upass" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
              <div className="field"><label htmlFor="uname">Full name</label><input id="uname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field">
                <label htmlFor="urole">Role</label>
                <select id="urole" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>)}
                </select>
              </div>
              {(form.role === 'student' || form.role === 'parent') && (
                <div className="field">
                  <label htmlFor="ulearner">Linked learner</label>
                  <select id="ulearner" value={form.learnerId} onChange={(e) => setForm({ ...form, learnerId: e.target.value })}>
                    <option value="">— none —</option>
                    {learners.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.adm})</option>)}
                  </select>
                </div>
              )}
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'invite' && (
        <Modal title="Invite a user by email" onClose={() => setModal(null)}
          footer={<><button className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-ink" form="invite-form" type="submit">Send invite</button></>}>
          <form id="invite-form" onSubmit={saveInvite} noValidate>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <div className="form-grid">
              <div className="field"><label htmlFor="iemail">Email</label><input id="iemail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoFocus /></div>
              <div className="field"><label htmlFor="iname">Full name</label><input id="iname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field">
                <label htmlFor="irole">Role</label>
                <select id="irole" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r] || r}</option>)}
                </select>
              </div>
              {(form.role === 'student' || form.role === 'parent') && (
                <div className="field">
                  <label htmlFor="ilearner">Linked learner</label>
                  <select id="ilearner" value={form.learnerId} onChange={(e) => setForm({ ...form, learnerId: e.target.value })}>
                    <option value="">— none —</option>
                    {learners.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.adm})</option>)}
                  </select>
                </div>
              )}
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.6rem' }}>
              An email with a link to set a password will be sent. The link expires in 7 days.
            </p>
          </form>
        </Modal>
      )}

      {canEdit && <Teaching />}
    </div>
  );
}
