import { useEffect, useState } from 'react';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { PageHead, Empty } from './ui.jsx';

export default function SuperAdmin() {
  const [schools, setSchools] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (isDemoMode()) { setError('The demo runs in this browser only.'); return; }
    setBusy(true); setError('');
    try {
      const r = await apiRequest('/api/schools');
      setSchools(r.schools || []);
    } catch (e) { setError(e.message || 'Could not load schools.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { load(); }, []);

  return (
    <div className="page">
      <PageHead eyebrow={`${schools.length} schools`} title="Super admin console" sub="All schools on this platform." />
      {error && <p style={{ color: 'crimson', marginBottom: '1rem' }}>{error}</p>}
      <div className="panel">
        <div className="panel-head"><h3>Schools</h3><button className="btn btn-sm" onClick={load} disabled={busy}>Refresh</button></div>
        <div className="table-wrap">
          {schools.length ? (
            <table className="table">
              <thead><tr><th>Name</th><th>County</th><th>Code</th><th>Learners</th><th>Users</th></tr></thead>
              <tbody>
                {schools.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Name">{s.name}</td>
                    <td data-label="County">{s.county}</td>
                    <td data-label="Code">{s.code}</td>
                    <td data-label="Learners">{s.learners}</td>
                    <td data-label="Users">{s.users}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No schools yet.</Empty>}
        </div>
      </div>
    </div>
  );
}