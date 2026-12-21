import { useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { apiRequest, isDemoMode } from '../lib/api.js';

export default function AI() {
  const { session } = useStore();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    setBusy(true);
    setError('');
    try {
      if (isDemoMode()) {
        setMessages([...next, { role: 'assistant', content: 'The demo runs in this browser only. Sign in to use the AI assistant.' }]);
        return;
      }
      const res = await apiRequest('/api/ai/chat', { method: 'POST', body: { messages: next } });
      setMessages([...next, { role: 'assistant', content: res.reply || '' }]);
    } catch (e) {
      setError(e.message || 'The AI request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="panel">
        <div className="panel-body">
          <span className="label">AI assistant</span>
          <h2 style={{ margin: '0.5rem 0' }}>Ask the assistant</h2>
          <p style={{ color: 'var(--ink-2)', marginBottom: '1rem' }}>
            Signed in as {session?.role || 'guest'}. The assistant uses Cloudflare Workers AI.
          </p>
          <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '0.75rem', minHeight: 200, marginBottom: '1rem', background: 'var(--paper-2)' }}>
            {messages.length === 0 && <p style={{ color: 'var(--ink-2)' }}>No messages yet.</p>}
            {messages.map((m, i) => (
              <div key={i} style={{ marginBottom: '0.75rem' }}>
                <b style={{ textTransform: 'capitalize' }}>{m.role}:</b> {m.content}
              </div>
            ))}
            {busy && <p style={{ color: 'var(--ink-2)' }}>Thinking...</p>}
            {error && <p style={{ color: 'crimson' }}>{error}</p>}
          </div>
          <div className="row">
            <input
              className="input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
              placeholder="Ask about learners, fees, attendance..."
              style={{ flex: 1 }}
            />
            <button className="btn btn-ink" onClick={send} disabled={busy || !input.trim()}>
              Send
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}