import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store.jsx';
import { apiRequest, ensureCsrf, setCsrfToken, setDemoMode } from '../lib/api.js';

const DEMO_ROLES = [
  { id: 'admin', name: 'School admin', note: 'Full workspace' },
  { id: 'teacher', name: 'Teacher', note: 'Classes & marks' },
  { id: 'student', name: 'Learner', note: 'Own results' },
  { id: 'parent', name: 'Parent', note: 'One learner' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function Auth({ mode }) {
  const { data, signIn, startDemo } = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [canResend, setCanResend] = useState(false);
  const [busy, setBusy] = useState(false);

  const isRegister = mode === 'register';

  // The login and register forms need a CSRF token before the first write.
  useEffect(() => {
    ensureCsrf().catch(() => {});
  }, []);

  const openDemo = (role) => {
    startDemo(role);
    navigate('/app');
  };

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
    setNotice('');
    setCanResend(false);
    setBusy(true);
    try {
      // This form is for a real account. Leave any browser-only demo first.
      setDemoMode(false);
      await ensureCsrf();
      if (isRegister) {
        const res = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: { schoolName: name.trim(), county: county.trim(), email: cleanEmail, password },
        });
        if (res.needsVerification) {
          setNotice(
            res.emailSent
              ? `We sent a link to ${res.email}. Open it to confirm your email, then sign in.`
              : `Your school is registered, but we could not send the email to ${res.email}. Try signing in to ask for a new link.`
          );
          return;
        }
        setCsrfToken(res.csrf);
        try {
          window.localStorage.setItem('somo_session', '1');
        } catch {
          /* ignore */
        }
        signIn(res.user);
      } else {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email: cleanEmail, password },
        });
        setCsrfToken(res.csrf);
        try {
          window.localStorage.setItem('somo_session', '1');
        } catch {
          /* ignore */
        }
        signIn(res.user);
      }
      navigate('/app');
    } catch (err) {
      setError(err?.message || 'Sign in failed. Try again.');
      setCanResend(err?.code === 'unverified' || /confirm your email/i.test(err?.message || ''));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-art">
        <Link to="/" className="brand" style={{ color: 'var(--paper)' }}>
          <span className="brand-mark" style={{ background: 'var(--paper)', color: 'var(--ink)' }}>
            S
          </span>
          Somo<em style={{ color: 'var(--gold)' }}>.</em>
        </Link>
        <div>
          <h1>
            One calm place for <em>every record.</em>
          </h1>
          <div className="quote-line" style={{ marginTop: '1.4rem' }}>
            Learners, marks, report cards, fees and timetables. Ready before the
            bell rings.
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

          <h2>{isRegister ? 'Register a school' : 'Try the demo'}</h2>
          <p className="lead">
            {isRegister
              ? 'Create a real school account. You can invite teachers right after.'
              : 'Pick a role to open the sample school. It runs in this browser only and needs no password.'}
          </p>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {canResend && (
            <p>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  try {
                    await ensureCsrf();
                    await apiRequest('/api/auth/resend-verification', { method: 'POST', body: { email: email.trim().toLowerCase() } });
                    setCanResend(false);
                    setError('');
                    setNotice('If that address is registered and not yet confirmed, a new link is on its way.');
                  } catch (err) {
                    setError(err?.message || 'Could not send the link.');
                  }
                }}
              >
                Send me a new link
              </button>
            </p>
          )}
          {notice && (
            <div className="form-note" role="status">
              {notice}
            </div>
          )}

          {!isRegister && (
            <>
              <div
                className="role-grid"
                role="group"
                aria-label="Choose a demo role"
              >
                {DEMO_ROLES.map((r) => (
                  <button
                    type="button"
                    key={r.id}
                    className="role-box demo-role"
                    onClick={() => openDemo(r.id)}
                  >
                    {r.name}
                    <span>{r.note}</span>
                  </button>
                ))}
              </div>
              <p className="demo-note">
                <b>Demo workspace.</b> This sample school lives in this browser
                only. There is no password and no real account. Use{' '}
                <b>View as</b> in the sidebar to switch roles at any time.
              </p>

              <p className="auth-divider">
                <span>Or sign in to a real school account</span>
              </p>
              <p className="demo-note" style={{ marginTop: 0 }}>
                The form below signs in to a real account on our server. Demo
                roles never use these fields, so no demo email or password is
                needed above.
              </p>
            </>
          )}

          {isRegister && (
            <div className="demo-banner">
              <b>Real account:</b> this creates a school account on our server,
              signs you in and starts an empty workspace for your school.
            </div>
          )}

          <form onSubmit={submit} noValidate>
            {isRegister && (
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
            )}

            <div className="field">
              <label htmlFor="email">{isRegister ? 'Admin email' : 'Email'}</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@school.ac.ke"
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
              {!isRegister && (
                <p style={{ marginTop: '0.4rem', fontSize: '0.8rem' }}>
                  <Link to="/forgot-password">Forgot your password?</Link>
                </p>
              )}
            </div>

            <button className="btn btn-ink btn-block" type="submit" style={{ marginTop: '0.4rem' }} disabled={busy}>
              {busy ? 'Working…' : isRegister ? 'Create the school account →' : 'Sign in →'}
            </button>
          </form>

          <div className="demo-note">
            {isRegister
              ? 'A real account uses a hashed password and a secure session cookie. By creating one you agree to the Terms and the Privacy Policy.'
              : 'The demo is the fastest way to try every screen. A real account needs an email and a password that our server checks.'}
          </div>

          <p className="auth-foot">
            <Link to="/">← Back to the website</Link>
            {' · '}
            <Link to="/privacy">Privacy</Link>
            {' · '}
            <Link to="/terms">Terms</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
