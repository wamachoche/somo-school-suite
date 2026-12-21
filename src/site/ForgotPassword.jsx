import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, ensureCsrf } from '../lib/api.js';

const EMAIL_RE = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/;

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) { setError('Enter a valid email address.'); return; }
    setError(''); setBusy(true);
    try {
      await ensureCsrf();
      await apiRequest('/api/auth/forgot-password', { method: 'POST', body: { email: clean } });
      setDone(true);
    } catch (err) {
      setError(err?.message || 'Could not send the reset link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <main className="auth-panel">
        <div className="auth-card">
          <h2>Reset your password</h2>
          {done ? (
            <>
              <p className="lead">If that email is registered, a reset link has been sent.</p>
              <p className="auth-foot"><Link to="/login">Back to sign in</Link></p>
            </>
          ) : (
            <>
              {error && <div className="form-error" role="alert">{error}</div>}
              <form onSubmit={submit} noValidate>
                <div className="field">
                  <label htmlFor="email">Email</label>
                  <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
                </div>
                <button className="btn btn-ink btn-block" type="submit" disabled={busy}>
                  {busy ? 'Sending…' : 'Send reset link →'}
                </button>
              </form>
              <p className="auth-foot"><Link to="/login">Back to sign in</Link></p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}