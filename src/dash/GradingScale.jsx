import { useState } from 'react';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { DEFAULT_SCALES } from '../lib/grading.js';
import { getGradeScale, setGradeScales } from '../lib/seed.js';

// Shows the marks that earn each grade. A school admin can change them.
export default function GradingScale({ curriculum, canEdit, onMessage }) {
  const base = DEFAULT_SCALES[curriculum];
  const current = getGradeScale(curriculum);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const editing = draft !== null;
  const editable = canEdit && !isDemoMode();

  const start = () => setDraft(Object.fromEntries(base.grades.map((g) => [g, String(current[g])])));

  const save = async () => {
    const mins = {};
    for (const g of base.grades) {
      const n = Number(draft[g]);
      if (draft[g] === '' || !Number.isInteger(n)) return onMessage(`The minimum for ${g} must be a whole number.`);
      mins[g] = n;
    }
    setBusy(true);
    try {
      const res = await apiRequest(`/api/grading/${encodeURIComponent(curriculum)}`, { method: 'PUT', body: { mins } });
      setGradeScales({ CBE: getGradeScale('CBE'), '8-4-4': getGradeScale('8-4-4'), [curriculum]: res.mins });
      setDraft(null);
      onMessage('Grading scale saved.');
    } catch (e) {
      onMessage(e.message || 'Could not save the grading scale.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p style={{ marginBottom: '0.6rem' }}>
        <b>{curriculum}:</b>{' '}
        {base.grades.map((g) => `${g} ${current[g]}+`).join(' · ')} · {base.floor} below {current[base.grades[base.grades.length - 1]]}.
      </p>
      {editing && (
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.6rem' }}>
          {base.grades.map((g) => (
            <label key={g} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <span className="mono">{g}</span>
              <input
                type="number"
                min="1"
                max="100"
                style={{ width: '4.5rem' }}
                value={draft[g]}
                onChange={(e) => setDraft({ ...draft, [g]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
      {editable && (
        <div className="no-print">
          {editing ? (
            <>
              <button className="btn btn-ink btn-sm" onClick={save} disabled={busy}>Save scale</button>{' '}
              <button className="btn btn-sm" onClick={() => setDraft(null)} disabled={busy}>Cancel</button>
            </>
          ) : (
            <button className="btn btn-sm" onClick={start}>Change grade boundaries</button>
          )}
        </div>
      )}
    </div>
  );
}
