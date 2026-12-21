import { useEffect, useState } from 'react';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { PageHead } from './ui.jsx';

export default function SMS() {
  const [status, setStatus] = useState({ configured: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ to: '', message: '' });
  const [result, setResult] = useState(null);

  const load = async () => {
    if (isDemoMode()) { setError('The demo runs in this browser only. Sign in to use SMS.'); return; }
    try {
      const s = await apiRequest('/api/sms/status');
      setStatus(s);
    } catch (e) { setError(e.message || 'Could not load status.'); }
  };
  useEffect(() => { load(); }, []);

  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try {
      const r = await apiRequest('/api/sms/send', { method: 'POST', body: { to: form.to, message: form.message } });
      setResult(r);
      setForm({ to: '', message: '' });
    } catch (e) { setError(e.message || 'Could not send SMS.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="page">
      <PageHead eyebrow="Africa's Talking" title="SMS" sub="Send SMS notifications to parents and staff." />
      {!status.configured && <p style={{ color: 'crimson', marginBottom: '1rem' }}>SMS is not configured on the server.</p>}
      {error && <p style={{ color: 'crimson', marginBottom: '1rem' }}>{error}</p>}
      <div className="panel">
        <div className="panel-head"><h3>Compose</h3></div>
        <div className="panel-body">
          <form onSubmit={send} noValidate>
            <div className="field"><label>To (comma separated phone numbers)</label><input value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} placeholder="2547..." /></div>
            <div className="field"><label>Message</label><textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} rows={4} /></div>
            <button className="btn btn-ink btn-sm" type="submit" disabled={busy || !status.configured}>Send</button>
          </form>
          {result && <p style={{ marginTop: '1rem', color: 'green' }}>Sent.</p>}
        </div>
      </div>
    </div>
  );
}