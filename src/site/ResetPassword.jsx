import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { apiRequest, ensureCsrf } from '../lib/api.js';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 8) { setError('Use 8 characters or more.'); return; }
    if (!token) { setError('The link is missing its token.'); return; }
    setError(''); setBusy(true);
    try {
      await ensureCsrf();
      await apiRequest('/api/auth/reset-password', { method: 'POST', body: { token, password } });
      setDone(true);
      window.setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err?.message || 'Could not reset the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <main className="auth-panel">
        <div className="auth-card">
          <h2>Set a new password</h2>
          {done ? (
            <p className="lead">Password updated. Redirecting to sign in…</p>
          ) : (
            <>
              {error && <div className="form-error" role="alert">{error}</div>}
              <form onSubmit={submit} noValidate>
                <div className="field">
                  <label htmlFor="password">New password</label>
                  <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus minLength={8} />
                </div>
                <button className="btn btn-ink btn-block" type="submit" disabled={busy}>
                  {busy ? 'Saving…' : 'Set password →'}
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