import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import LiveClock from './LiveClock.jsx';

const NAV = [
  { to: '/app', label: 'Overview', icon: '01', roles: ['admin', 'teacher', 'student', 'parent'], end: true },
  { to: '/app/learners', label: 'Learners', icon: '02', roles: ['admin', 'teacher'] },
  { to: '/app/academics', label: 'Academics', icon: '03', roles: ['admin', 'teacher'] },
  { to: '/app/reports', label: 'Report cards', icon: '04', roles: ['admin', 'teacher', 'student', 'parent'] },
  { to: '/app/fees', label: 'Fees', icon: '05', roles: ['admin', 'parent'] },
  { to: '/app/timetable', label: 'Timetable', icon: '06', roles: ['admin', 'teacher', 'student', 'parent'] },
  { to: '/app/analytics', label: 'Analytics', icon: '07', roles: ['admin'] },
  { to: '/app/people', label: 'Staff & notices', icon: '08', roles: ['admin', 'teacher', 'student', 'parent', 'school_admin', 'super_admin', 'head_teacher', 'deputy_principal', 'accountant', 'registrar', 'librarian', 'support_staff'] },
  { to: '/app/staff', label: 'Staff records', icon: '09', roles: ['admin', 'school_admin', 'super_admin', 'head_teacher', 'deputy_principal', 'registrar'] },
  { to: '/app/attendance', label: 'Attendance', icon: '10', roles: ['admin', 'school_admin', 'super_admin', 'head_teacher', 'deputy_principal', 'teacher', 'registrar', 'support_staff', 'student', 'parent'] },
  { to: '/app/users', label: 'Users', icon: '11', roles: ['admin', 'school_admin', 'super_admin'] },
  { to: '/app/assistant', label: 'AI assistant', icon: '12', roles: ['admin', 'teacher', 'student', 'parent', 'school_admin', 'super_admin', 'head_teacher', 'deputy_principal', 'accountant', 'registrar', 'librarian', 'support_staff'] },
  { to: '/app/files', label: 'Files', icon: '13', roles: ['admin', 'school_admin', 'super_admin'] },
  { to: '/app/library', label: 'Library', icon: '14', roles: ['admin', 'school_admin', 'super_admin', 'librarian', 'teacher', 'student'] },
  { to: '/app/inventory', label: 'Inventory', icon: '15', roles: ['admin', 'school_admin', 'super_admin', 'accountant', 'support_staff'] },
  { to: '/app/transport', label: 'Transport', icon: '16', roles: ['admin', 'school_admin', 'super_admin', 'support_staff', 'parent', 'student'] },
  { to: '/app/boarding', label: 'Boarding', icon: '17', roles: ['admin', 'school_admin', 'super_admin', 'support_staff', 'parent', 'student'] },
  { to: '/app/meals', label: 'Meals', icon: '18', roles: ['admin', 'school_admin', 'super_admin', 'support_staff', 'parent', 'student'] },
  { to: '/app/medical', label: 'Medical', icon: '19', roles: ['admin', 'school_admin', 'super_admin', 'teacher', 'support_staff', 'parent'] },
  { to: '/app/discipline', label: 'Discipline', icon: '20', roles: ['admin', 'school_admin', 'super_admin', 'head_teacher', 'deputy_principal', 'teacher'] },
  { to: '/app/console', label: 'Console', icon: '21', roles: ['super_admin'] },
  { to: '/app/payments', label: 'Payments', icon: '22', roles: ['admin', 'school_admin', 'super_admin', 'accountant'] },
  { to: '/app/sms', label: 'SMS', icon: '23', roles: ['admin', 'school_admin', 'super_admin'] },
];

const ROLE_OPTIONS = [
  { id: 'admin', label: 'School admin' },
  { id: 'super_admin', label: 'Super admin' },
  { id: 'head_teacher', label: 'Head teacher' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'accountant', label: 'Accountant' },
  { id: 'registrar', label: 'Registrar' },
  { id: 'librarian', label: 'Librarian' },
  { id: 'support_staff', label: 'Support staff' },
  { id: 'student', label: 'Learner' },
  { id: 'parent', label: 'Parent' },
];

export default function Dashboard() {
  const { data, session, signIn, signOut, resetDemo } = useStore();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const role = session?.role || 'admin';
  const items = NAV.filter((n) => n.roles.includes(role));
  const current = [...NAV].reverse().find((n) => n.to === location.pathname) || NAV[0];

  const switchRole = (nextRole, learnerId) => {
    signIn({
      ...session,
      role: nextRole,
      learnerId:
        nextRole === 'student' || nextRole === 'parent'
          ? learnerId || session?.learnerId || data.learners[0]?.id
          : null,
    });
    if (!NAV.find((n) => n.to === location.pathname)?.roles.includes(nextRole)) {
      navigate('/app');
    }
  };

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to main content</a>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`side ${open ? 'open' : ''}`}>
        <Link to="/" className="brand">
          <span className="brand-mark">S</span>
          Somo<em>.</em>
        </Link>
        <div className="side-school">
          {data.school.name}
          <br />
          {data.school.county} · {data.school.code}
        </div>
        <nav className="side-nav">
          {items.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <span className="ico">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-user">
            <span className="avatar">{role.slice(0, 1).toUpperCase()}</span>
            <div>
              <b>{session?.email || 'demo@somo.school'}</b>
              <span>{role}</span>
            </div>
          </div>
          <div className="field" style={{ marginBottom: '0.5rem' }}>
            <label style={{ color: 'rgba(243,238,226,0.5)' }}>View as (demo)</label>
            <select
              value={role}
              aria-label="View the demo as a role"
              onChange={(e) => switchRole(e.target.value)}
              style={{ background: 'rgba(243,238,226,0.08)', color: 'var(--paper)', borderColor: 'rgba(243,238,226,0.35)' }}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r.id} value={r.id} style={{ color: 'var(--ink)' }}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          {(role === 'student' || role === 'parent') && (
            <div className="field" style={{ marginBottom: '0.5rem' }}>
              <label style={{ color: 'rgba(243,238,226,0.5)' }}>Learner (demo)</label>
              <select
                value={session?.learnerId || data.learners[0]?.id}
                aria-label="Choose the learner shown in this demo"
                onChange={(e) => switchRole(role, e.target.value)}
                style={{ background: 'rgba(243,238,226,0.08)', color: 'var(--paper)', borderColor: 'rgba(243,238,226,0.35)' }}
              >
                {data.learners.map((l) => (
                  <option key={l.id} value={l.id} style={{ color: 'var(--ink)' }}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="side-actions">
            <Link to="/" className="btn btn-sm">Website</Link>
            <button
              className="btn btn-sm"
              onClick={() => {
                signOut();
                navigate('/login');
              }}
            >
              Sign out
            </button>
          </div>
          {session?.demo && (
            <div className="side-actions" style={{ marginTop: '0.4rem' }}>
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => {
                  resetDemo();
                  navigate('/app');
                }}
              >
                Reset demo data
              </button>
            </div>
          )}
        </div>
      </aside>

      <main className="dash-main" id="main" tabIndex={-1}>
        <div className="topbar">
          <div className="row">
            <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Open menu">☰</button>
            <span className="crumb">
              {data.school.name} / <b>{current.label}</b>
            </span>
          </div>
          <div className="row">
            <LiveClock />
            <span className="term-chip">{data.school.term}</span>
            <Link to="/app/reports" className="btn btn-sm">Report cards</Link>
          </div>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
