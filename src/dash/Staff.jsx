import { useMemo, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { PageHead, Modal, Avatar, Empty } from './ui.jsx';
import { paginate } from '../lib/rules.js';
import { useToast, useConfirm } from '../lib/ui.jsx';

const PAGE_SIZE = 10;
const blank = { employeeNo: '', name: '', department: '', position: '', phone: '', email: '', joined: '' };

export default function Staff() {
  const { data, session, addStaff, updateStaff, deleteStaff } = useStore();
  const role = session?.role || 'admin';
  const canEdit = role === 'admin' || role === 'school_admin' || role === 'super_admin';
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(blank);
  const [formError, setFormError] = useState('');
  const [page, setPage] = useState(1);
  const say = useToast();
  const confirm = useConfirm();

  const staff = useMemo(() => {
    let rows = data.staff || [];
    const needle = q.trim().toLowerCase();
    if (needle) {
      rows = rows.filter((s) =>
        s.name.toLowerCase().includes(needle) ||
        (s.employeeNo || '').toLowerCase().includes(needle) ||
        (s.department || '').toLowerCase().includes(needle)
      );
    }
    return [...rows].sort((a, b) => a.name.localeCompare(b.name));
  }, [data.staff, q]);

  const paged = paginate(staff, page, PAGE_SIZE);

  const openAdd = () => { setForm(blank); setFormError(''); setModal({ type: 'add' }); };
  const openEdit = (s) => {
    setFormError('');
    setForm({
      employeeNo: s.employeeNo || '',
      name: s.name,
      department: s.department || '',
      position: s.position || '',
      phone: s.phone || '',
      email: s.email || '',
      joined: s.joined || '',
    });
    setModal({ type: 'edit', staff: s });
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setFormError('Enter the staff name.'); return; }
    if (!form.employeeNo.trim()) { setFormError('Enter the employee number.'); return; }
    setFormError('');
    if (modal.type === 'add') {
      const err = await addStaff({ ...form, name: form.name.trim(), employeeNo: form.employeeNo.trim() });
      if (err) { setFormError(err); return; }
      say('Staff member added.');
    } else {
      const err = await updateStaff(modal.staff.id, {
        name: form.name.trim(),
        department: form.department,
        position: form.position,
        phone: form.phone,
        email: form.email,
        status: modal.staff.status,
      });
      if (err) { setFormError(err); return; }
      say('Staff record updated.');
    }
    setModal(null);
  };

  const remove = async (s) => {
    const ok = await confirm({
      title: `Remove ${s.name}?`,
      body: 'This staff record will be removed. This step cannot be undone.',
      confirmLabel: 'Remove record',
      danger: true,
    });
    if (ok) {
      const err = await deleteStaff(s.id);
      if (err) { say(err, 'error'); return; }
      setModal(null);
      say(`${s.name} removed.`);
    }
  };

  return (
    <div className="page">
      <PageHead
        eyebrow={`${(data.staff || []).length} staff records`}
        title="Staff"
        sub="Employee records, departments and contacts."
        actions={canEdit ? <button className="btn btn-ink btn-sm" onClick={openAdd}>+ Add staff</button> : null}
      />

      <div className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <input className="input search" placeholder="Search name, employee no. or department"
              value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search staff" />
          </div>
          <span className="label plain">{staff.length} shown</span>
        </div>
        <div className="table-wrap">
          {staff.length ? (
            <table className="table">
              <thead>
                <tr><th>Staff member</th><th>Employee no.</th><th>Department</th><th>Position</th><th>Phone</th><th style={{ textAlign: 'right' }}>Actions</th></tr>
              </thead>
              <tbody>
                {paged.rows.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Staff member">
                      <span className="person"><Avatar name={s.name} small />{s.name}</span>
                    </td>
                    <td className="mono" data-label="Employee no.">{s.employeeNo}</td>
                    <td data-label="Department">{s.department || '–'}</td>
                    <td data-label="Position">{s.position || '–'}</td>
                    <td className="mono" data-label="Phone">{s.phone || '–'}</td>
                    <td data-label="Actions">
                      <div className="actions">
                        {canEdit && <button className="btn btn-sm" onClick={() => openEdit(s)}>Edit</button>}
                        {canEdit && <button className="btn btn-sm btn-danger" onClick={() => remove(s)}>Remove</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>No staff records yet.</Empty>
          )}
        </div>
        {paged.pages > 1 && (
          <div className="pager">
            <span>Page {paged.page} of {paged.pages} · {paged.total} staff</span>
            <div className="pager-btns">
              <button className="btn btn-sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={paged.page === 1}>← Previous</button>
              <button className="btn btn-sm" onClick={() => setPage((p) => Math.min(paged.pages, p + 1))} disabled={paged.page === paged.pages}>Next →</button>
            </div>
          </div>
        )}
      </div>

      {modal?.type === 'add' && (
        <Modal title="Add staff member" onClose={() => setModal(null)}
          footer={<><button className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-ink" form="staff-form" type="submit">Save</button></>}>
          <form id="staff-form" onSubmit={save} noValidate>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <div className="form-grid">
              <div className="field"><label htmlFor="semp">Employee number</label><input id="semp" value={form.employeeNo} onChange={(e) => setForm({ ...form, employeeNo: e.target.value })} autoFocus /></div>
              <div className="field"><label htmlFor="sname">Full name</label><input id="sname" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field"><label htmlFor="sdept">Department</label><input id="sdept" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
              <div className="field"><label htmlFor="spos">Position</label><input id="spos" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} /></div>
              <div className="field"><label htmlFor="sphone">Phone</label><input id="sphone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div className="field"><label htmlFor="semail">Email</label><input id="semail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            </div>
          </form>
        </Modal>
      )}

      {modal?.type === 'edit' && (
        <Modal title={`Edit ${modal.staff.name}`} onClose={() => setModal(null)}
          footer={<><button className="btn btn-danger" onClick={() => remove(modal.staff)}>Remove</button><button className="btn btn-ink" form="staff-form-edit" type="submit">Save changes</button></>}>
          <form id="staff-form-edit" onSubmit={save} noValidate>
            {formError && <div className="form-error" role="alert">{formError}</div>}
            <div className="form-grid">
              <div className="field"><label htmlFor="ename">Full name</label><input id="ename" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field"><label htmlFor="edept">Department</label><input id="edept" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
              <div className="field"><label htmlFor="epos">Position</label><input id="epos" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} /></div>
              <div className="field"><label htmlFor="ephone">Phone</label><input id="ephone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div className="field"><label htmlFor="eemail">Email</label><input id="eemail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            </div>
          </form>
        </Modal>
      )}

    </div>
  );
}