import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';

const NAV = [
  { to: '/app', label: 'Overview', icon: '01', roles: ['admin', 'teacher', 'student', 'parent'], end: true },
  { to: '/app/learners', label: 'Learners', icon: '02', roles: ['admin', 'teacher'] },
  { to: '/app/academics', label: 'Academics', icon: '03', roles: ['admin', 'teacher'] },
  { to: '/app/reports', label: 'Report cards', icon: '04', roles: ['admin', 'teacher', 'student', 'parent'] },
  { to: '/app/fees', label: 'Fees', icon: '05', roles: ['admin', 'parent'] },
  { to: '/app/timetable', label: 'Timetable', icon: '06', roles: ['admin', 'teacher', 'student', 'parent'] },
  { to: '/app/analytics', label: 'Analytics', icon: '07', roles: ['admin'] },
  { to: '/app/people', label: 'Staff & notices', icon: '08', roles: ['admin', 'teacher', 'student', 'parent'] },
];

const ROLE_OPTIONS = [
  { id: 'admin', label: 'School admin' },
  { id: 'teacher', label: 'Teacher' },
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
            <span className="term-chip">{data.school.term}</span>
            <Link to="/app/reports" className="btn btn-sm">Report cards</Link>
          </div>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
