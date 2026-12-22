import { useEffect, useState } from 'react';
import { useStore } from '../lib/store.jsx';
import { apiRequest, isDemoMode } from '../lib/api.js';

// The server only accepts letters, digits and . _ - ( ) in a file name.
function safeName(name) {
  const clean = String(name || 'file').replace(/[^A-Za-z0-9._()-]+/g, '_').replace(/\.{2,}/g, '.');
  return clean.slice(0, 120) || 'file';
}

export default function Files() {
  const { session } = useStore();
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  // Files live in two areas: records about people, and learning resources.
  const [area, setArea] = useState('documents');

  const load = async (which = area) => {
    setBusy(true);
    setError('');
    try {
      if (isDemoMode()) {
        setError('The demo runs in this browser only. Sign in to use storage.');
        return;
      }
      const st = await apiRequest('/api/storage/status');
      setStatus(st);
      if (st.configured) {
        const res = await apiRequest(`/api/storage/files?area=${which}`);
        setFiles(res.files || []);
      }
    } catch (e) {
      setError(e.message || 'Could not load files.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(area); }, [area]);

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const presign = await apiRequest('/api/storage/presign-upload', {
        method: 'POST',
        body: { key: `schools/${session?.schoolId}/${area}/${safeName(file.name)}`, contentType: file.type },
      });
      const put = await fetch(presign.url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (!put.ok) throw new Error('Upload failed.');
      await load(area);
    } catch (e) {
      setError(e.message || 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (key) => {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/storage/files', { method: 'DELETE', body: { key } });
      await load(area);
    } catch (e) {
      setError(e.message || 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const download = async (key) => {
    try {
      const res = await apiRequest(`/api/storage/presign-download?key=${encodeURIComponent(key)}`);
      window.open(res.url, '_blank');
    } catch (e) {
      setError(e.message || 'Could not get download link.');
    }
  };

  return (
    <div className="page">
      <div className="panel">
        <div className="panel-body">
          <span className="label">Files</span>
          <h2 style={{ margin: '0.5rem 0' }}>Stored files</h2>
          <p style={{ color: 'var(--ink-2)', marginBottom: '1rem' }}>
            Storage uses Cloudflare R2 (or Oracle). Status: {status ? (status.configured ? 'configured' : 'not configured') : 'checking...'}
          </p>
          {error && <p style={{ color: 'crimson', marginBottom: '1rem' }}>{error}</p>}
          <div className="row" style={{ marginBottom: '1rem' }}>
            <input
              type="file"
              onChange={(e) => upload(e.target.files?.[0])}
              disabled={busy || !status?.configured}
            />
            <select value={area} onChange={(e) => setArea(e.target.value)} disabled={busy} aria-label="File area">
              <option value="documents">Documents</option>
              <option value="resources">Learning resources</option>
            </select>
            <button className="btn btn-sm" onClick={() => load(area)} disabled={busy}>Refresh</button>
          </div>
          {files.length === 0 ? (
            <p style={{ color: 'var(--ink-2)' }}>No files yet.</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {files.map((f) => (
                <li key={f.key} className="row" style={{ justifyContent: 'space-between', padding: '0.4rem 0', borderBottom: '1px solid var(--line)' }}>
                  <span>{f.name || f.key} ({f.size} bytes)</span>
                  <span className="row">
                    <button className="btn btn-sm" onClick={() => download(f.key)}>Download</button>
                    <button className="btn btn-sm" onClick={() => remove(f.key)}>Delete</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}