import { useCallback, useEffect, useState } from 'react';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { PageHead, Empty } from './ui.jsx';
import { useToast } from '../lib/ui.jsx';
import { isManager } from '../lib/rules.js';

const ROLE_LABELS = {
  super_admin: 'Super admin', school_admin: 'School admin', admin: 'Admin', head_teacher: 'Head teacher',
  deputy_principal: 'Deputy principal', teacher: 'Teacher', accountant: 'Accountant', registrar: 'Registrar',
  librarian: 'Librarian', support_staff: 'Support staff',
};
const STATUS = { none: '', requested: 'Waiting', granted: 'Allowed', declined: 'Declined' };

// Ask for a page you do not have, and (for admins and head teachers) decide the requests.
export default function Access() {
  const { session, reload } = useStore();
  const role = session?.role || 'admin';
  const say = useToast();
  const manager = isManager(role);
  const decider = manager || role === 'head_teacher' || role === 'deputy_principal';
  const demo = isDemoMode();

  const [mine, setMine] = useState([]);
  const [requests, setRequests] = useState([]);
  const [people, setPeople] = useState([]);
  const [reasons, setReasons] = useState({});
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    if (demo) return;
    try {
      if (!manager) setMine((await apiRequest('/api/access/mine')).areas || []);
      if (decider) {
        const [r, p] = await Promise.all([apiRequest('/api/access/requests'), apiRequest('/api/access/people')]);
        setRequests((r.requests || []).filter((x) => x.status === 'requested'));
        setPeople(p.people || []);
      }
    } catch (e) {
      say(e.message || 'Could not load access.');
    }
  }, [demo, manager, decider, say]);
  useEffect(() => { load(); }, [load]);

  const ask = async (area) => {
    setBusy(area);
    try {
      await apiRequest('/api/access/request', { method: 'POST', body: { area, reason: reasons[area] || '' } });
      say('Request sent. You will see the page in your menu once it is allowed.');
      await load();
    } catch (e) {
      say(e.message || 'Could not send the request.');
    } finally { setBusy(''); }
  };

  const decide = async (userId, area, granted) => {
    setBusy(`${userId}|${area}`);
    try {
      await apiRequest(`/api/access/${userId}/${area}`, { method: 'PUT', body: { granted } });
      say(granted ? 'Access allowed.' : 'Access removed.');
      await load();
    } catch (e) {
      say(e.message || 'Could not change access.');
    } finally { setBusy(''); }
  };

  const refreshMenu = () => { try { reload?.(); } catch { /* ignore */ } };
  const anyGranted = mine.some((m) => m.status === 'granted');

  return (
    <div className="page">
      <PageHead
        eyebrow="Pages beyond your role"
        title="Access"
        sub={decider
          ? 'Allow or remove extra pages for the people you look after. They get read-only access; adding and changing records stays with the school admin.'
          : 'Ask for a page you need for your work. Your school admin or head teacher decides.'}
      />

      {demo && <div className="role-banner"><b>Demo mode.</b> Access requests work on a real school account.</div>}

      {!manager && (
        <div className="panel" style={{ marginBottom: '1.2rem' }}>
          <div className="panel-head"><h3>Request a page</h3></div>
          <div className="panel-body">
            {anyGranted && (
              <p role="status" style={{ fontSize: '0.88rem' }}>
                Some pages are now allowed. <button className="btn btn-sm" onClick={refreshMenu}>Refresh my menu</button>
              </p>
            )}
            {mine.length === 0 && <Empty>Nothing more to ask for.</Empty>}
            <div style={{ display: 'grid', gap: '0.7rem' }}>
              {mine.map((m) => (
                <div key={m.area} className="row" style={{ gap: '0.7rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <b style={{ minWidth: 120 }}>{m.label}</b>
                  {m.status === 'requested' && <span className="badge plain">Waiting for a decision</span>}
                  {m.status === 'granted' && <span className="badge plain">Allowed</span>}
                  {(m.status === 'none' || m.status === 'declined') && (
                    <>
                      {m.status === 'declined' && <span className="badge plain">Declined</span>}
                      <input
                        className="input"
                        style={{ flex: '1 1 200px', minWidth: 0 }}
                        placeholder="Why do you need it? (optional)"
                        maxLength={300}
                        value={reasons[m.area] || ''}
                        onChange={(e) => setReasons((r) => ({ ...r, [m.area]: e.target.value }))}
                        aria-label={`Reason for ${m.label}`}
                      />
                      <button className="btn btn-ink btn-sm" disabled={busy === m.area || demo} onClick={() => ask(m.area)}>
                        {busy === m.area ? 'Sending…' : 'Request'}
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {decider && (
        <>
          <div className="panel" style={{ marginBottom: '1.2rem' }}>
            <div className="panel-head"><h3>Waiting for you</h3><span className="label plain">{requests.length}</span></div>
            <div className="panel-body">
              {requests.length === 0 && <Empty>No requests waiting.</Empty>}
              <div style={{ display: 'grid', gap: '0.7rem' }}>
                {requests.map((r) => (
                  <div key={r.id} className="row" style={{ justifyContent: 'space-between', gap: '0.8rem', flexWrap: 'wrap' }}>
                    <div>
                      <b>{r.name}</b> <span className="badge plain">{ROLE_LABELS[r.role] || r.role}</span> wants <b>{r.areaLabel}</b>
                      {r.reason && <div style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>“{r.reason}”</div>}
                    </div>
                    <span className="row" style={{ gap: '0.4rem' }}>
                      <button className="btn btn-sm" disabled={!!busy} onClick={() => decide(r.userId, r.area, false)}>Decline</button>
                      <button className="btn btn-ink btn-sm" disabled={!!busy} onClick={() => decide(r.userId, r.area, true)}>Allow</button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h3>Who can open what</h3></div>
            <div className="panel-body" style={{ display: 'grid', gap: '0.9rem' }}>
              {people.length === 0 && <Empty>No staff accounts to manage yet.</Empty>}
              {people.map((p) => (
                <div key={p.id}>
                  <b>{p.name}</b> <span className="badge plain">{ROLE_LABELS[p.role] || p.role}</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem 1.2rem', marginTop: '0.4rem' }}>
                    {p.options.map((o) => {
                      const on = o.status === 'granted';
                      return (
                        <label key={o.area} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.88rem' }}>
                          <input
                            type="checkbox"
                            role="switch"
                            checked={on}
                            disabled={busy === `${p.id}|${o.area}`}
                            onChange={() => decide(p.id, o.area, !on)}
                          />
                          {o.label}
                          {o.status === 'requested' && <span className="badge plain">{STATUS.requested}</span>}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
