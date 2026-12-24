import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiRequest, ensureCsrf } from '../lib/api.js';

// The page the emailed link opens. It confirms the address, then points to sign in.
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState(token ? 'working' : 'missing');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return;
    let live = true;
    (async () => {
      try {
        await ensureCsrf();
        await apiRequest('/api/auth/verify-email', { method: 'POST', body: { token } });
        if (live) setState('done');
      } catch (err) {
        if (live) {
          setError(err?.message || 'Could not confirm the email.');
          setState('failed');
        }
      }
    })();
    return () => { live = false; };
  }, [token]);

  return (
    <div className="auth-page">
      <main className="auth-panel">
        <div className="auth-card">
          <h2>Confirm your email</h2>
          {state === 'working' && <p className="lead">Confirming…</p>}
          {state === 'done' && <p className="lead">Your email is confirmed. You can sign in now.</p>}
          {state === 'missing' && <p className="lead">This link is missing its code. Open the link from the email again.</p>}
          {state === 'failed' && <div className="form-error" role="alert">{error}</div>}
          <p className="auth-foot"><Link to="/login">Go to sign in</Link></p>
        </div>
      </main>
    </div>
  );
}
