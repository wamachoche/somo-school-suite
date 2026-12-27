import { useState } from 'react';
import { apiRequest } from '../lib/api.js';
import { useStore } from '../lib/store.jsx';
import { cleanAdmPrefix, nextAdmissionNumber } from '../lib/rules.js';

// A school admin chooses the letters at the front of new admission numbers.
// Numbers already given out are never changed.
export default function AdmissionPrefix() {
  const { data, updateSchool } = useStore();
  const current = data.school.admPrefix || 'SOM';
  const [value, setValue] = useState(current);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const clean = cleanAdmPrefix(value);
  const year = Number(String(new Date().getFullYear()).slice(2));
  const preview = nextAdmissionNumber(data.learners, year, clean || current);

  const save = async () => {
    if (!clean) {
      setMessage('Use 2 to 6 capital letters or digits, starting with a letter, for example NGO.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest('/api/school/admission-prefix', { method: 'PUT', body: { prefix: clean } });
      await updateSchool({ admPrefix: res.prefix });
      setValue(res.prefix);
      setMessage(`Saved. New learners will get numbers like ${res.prefix}/${year}/001. Existing numbers are unchanged.`);
    } catch (e) {
      setMessage(e.message || 'Could not save the prefix.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel no-print" style={{ marginTop: '1.2rem' }}>
      <div className="panel-head"><h3>Admission numbers</h3></div>
      <div className="panel-body">
        {message && <p role="status" style={{ marginBottom: '0.8rem' }}>{message}</p>}
        <div className="row" style={{ alignItems: 'flex-end', gap: '0.8rem', flexWrap: 'wrap' }}>
          <label>
            <span className="label plain">Prefix</span>
            <input
              value={value}
              maxLength={6}
              onChange={(e) => setValue(e.target.value.toUpperCase())}
              aria-label="Admission number prefix"
              style={{ width: '9rem' }}
            />
          </label>
          <button className="btn btn-ink btn-sm" onClick={save} disabled={busy || !clean || clean === current}>
            Save prefix
          </button>
        </div>
        <p className="label plain" style={{ marginTop: '0.6rem' }}>
          The next learner would get {preview}. Numbers already given out keep their old prefix.
        </p>
      </div>
    </div>
  );
}
