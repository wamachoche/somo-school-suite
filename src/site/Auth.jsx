import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { apiRequest, setCsrfToken } from '../lib/api.js';

const ROLES = [
  { id: 'admin', name: 'School admin', note: 'Full workspace' },
  { id: 'teacher', name: 'Teacher', note: 'Classes & marks' },
  { id: 'student', name: 'Learner', note: 'Own results' },
  { id: 'parent', name: 'Parent', note: 'One learner' },
];

// A readable school code from the school name. No server is involved.
function schoolCode(name) {
  const initials =
    name
      .replace(/[^A-Za-z ]/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 3) || 'SCH';
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 10000;
  return `${initials}-${String(hash).padStart(4, '0')}`;
}

export default function Auth({ mode }) {
  const { data, signIn, updateSchool } = useStore();
  const navigate = useNavigate();
  const [role, setRole] = useState('admin');
  const [learnerId, setLearnerId] = useState(data.learners[0]?.id || '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [error, setError] = useState('');

  const isRegister = mode === 'register';
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('Enter an email address.');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('The password must have at least 8 characters.');
      return;
    }
    if (isRegister && !name.trim()) {
      setError('Enter the school name.');
      return;
    }
    if (isRegister && !county.trim()) {
      setError('Enter the county.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      if (isRegister) {
        const res = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: { schoolName: name.trim(), county: county.trim(), email: cleanEmail, password },
        });
        setCsrfToken(res.csrf);
        signIn(res.user);
      } else {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email: cleanEmail, password },
        });
        setCsrfToken(res.csrf);
        signIn(res.user);
      }
      navigate('/app');
    } catch (err) {
      setError(err?.message || 'Sign in failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-art">
        <Link to="/" className="brand" style={{ color: 'var(--paper)' }}>
          <span className="brand-mark" style={{ background: 'var(--paper)', color: 'var(--ink)' }}>S</span>
          Somo<em style={{ color: 'var(--gold)' }}>.</em>
        </Link>
        <div>
          <h1>
            One calm place for <em>every record.</em>
          </h1>
          <div className="quote-line" style={{ marginTop: '1.4rem' }}>
            Learners, marks, report cards, fees and timetables. Ready before
            the bell rings.
          </div>
        </div>
        <p style={{ fontSize: '0.78rem', color: 'rgba(243,238,226,0.5)', fontFamily: 'var(--mono)' }}>
          SOMO SCHOOL SUITE · NAIROBI
        </p>
        <div className="circles" />
      </aside>

      <main className="auth-panel">
        <div className="auth-card">
          <div className="tabs">
            <button
              className={!isRegister ? 'on' : ''}
              onClick={() => navigate('/login')}
              type="button"
            >
              Sign in
            </button>
            <button
              className={isRegister ? 'on' : ''}
              onClick={() => navigate('/register')}
              type="button"
            >
              New school
            </button>
          </div>

          <h2>{isRegister ? 'Register a school' : 'Welcome back'}</h2>
          <p className="lead">
            {isRegister
              ? 'Create a workspace. You can invite teachers right after.'
              : 'Sign in to the demo workspace for Mwangaza School.'}
          </p>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          {isRegister && (
            <div className="demo-banner">
              <b>Demo only:</b> there is no server, so registering renames the
              workspace in this browser. It does not create a separate school
              account.
            </div>
          )}

          <form onSubmit={submit} noValidate>
            {isRegister ? (
              <>
                <div className="field">
                  <label htmlFor="school">School name</label>
                  <input
                    id="school"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Baraka Junior School"
                  />
                </div>
                <div className="field">
                  <label htmlFor="county">County</label>
                  <input
                    id="county"
                    value={county}
                    onChange={(e) => setCounty(e.target.value)}
                    placeholder="Nairobi"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="field">
                  <label>Sign in as</label>
                  <div className="role-grid">
                    {ROLES.map((r) => (
                      <button
                        type="button"
                        key={r.id}
                        className={`role-box ${role === r.id ? 'on' : ''}`}
                        onClick={() => setRole(r.id)}
                      >
                        {r.name}
                        <span>{r.note}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {(role === 'student' || role === 'parent') && (
                  <div className="field">
                    <label htmlFor="learner">Learner</label>
                    <select id="learner" value={learnerId} onChange={(e) => setLearnerId(e.target.value)}>
                      {data.learners.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name} · {l.adm}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div className="field">
              <label htmlFor="email">{isRegister ? 'Admin email' : 'Email'}</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isRegister ? 'admin@school.ac.ke' : 'admin@mwangaza.ac.ke'}
              />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                minLength={8}
                aria-describedby="password-help"
                required
              />
              <span id="password-help" style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
                Use 8 characters or more.
              </span>
            </div>

            <button className="btn btn-ink btn-block" type="submit" style={{ marginTop: '0.4rem' }} disabled={busy}>
              {busy ? 'Working…' : isRegister ? 'Create workspace →' : 'Enter the workspace →'}
            </button>
          </form>

          <div className="demo-note">
            <b>Demo:</b> use any email and a password of 8 or more characters.
            The workspace already has {data.learners.length} learners, marks,
            fees and announcements to try. This demo has no server and no real
            accounts. There is no password check, no password reset and no
            email. All data stays in this browser only.
          </div>

          <p className="auth-foot">
            <Link to="/">← Back to the website</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
