import { useEffect, useState } from 'react';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { useConfirm } from '../lib/ui.jsx';

// Send one notice to parents by SMS or email. Shown only to school admins.
export default function NoticeSend({ id, say }) {
  const confirm = useConfirm();
  const [channels, setChannels] = useState(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (isDemoMode()) return;
    apiRequest('/api/announcements/channels').then(setChannels).catch(() => setChannels(null));
  }, []);

  if (isDemoMode() || !channels) return null;

  const send = async (channel) => {
    const label = channel === 'sms' ? 'SMS' : 'email';
    const ok = await confirm({
      title: `Send this notice by ${label}?`,
      body: 'Every parent gets this notice once.',
      confirmLabel: `Send by ${label}`,
    });
    if (!ok) return;
    setBusy(channel);
    try {
      const res = await apiRequest(`/api/announcements/${id}/send`, { method: 'POST', body: { channel } });
      say(`Sent by ${label} to ${res.sent} parent${res.sent === 1 ? '' : 's'}${res.skipped ? `, ${res.skipped} skipped` : ''}.`);
    } catch (e) {
      say(e.message || `Could not send by ${label}.`);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="row no-print" style={{ gap: '0.4rem', marginTop: '0.5rem' }}>
      <button className="btn btn-sm" disabled={!channels.sms || !!busy} title={channels.sms ? '' : 'SMS is not set up yet'} onClick={() => send('sms')}>
        {busy === 'sms' ? 'Sending…' : 'Send by SMS'}
      </button>
      <button className="btn btn-sm" disabled={!channels.email || !!busy} title={channels.email ? '' : 'Email is not set up yet'} onClick={() => send('email')}>
        {busy === 'email' ? 'Sending…' : 'Send by email'}
      </button>
    </div>
  );
}
