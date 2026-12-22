import { useMemo, useState } from 'react';
import { useStore, allSubjects } from '../lib/store.jsx';
import { CLASSES, classById } from '../lib/seed.js';
import { DAYS, PERIODS, BREAKS, isBreak, PERIOD_NUMBERS, buildTimetable } from '../lib/schedule.js';
import { PageHead } from './ui.jsx';

export default function Timetable() {
  const { data } = useStore();
  const [cls, setCls] = useState(data.learners[0]?.cls || 'g7');
  const [seed, setSeed] = useState(7);

  const subjects = allSubjects(data, cls);
  const grid = useMemo(() => buildTimetable(subjects, seed + cls.charCodeAt(0) * 13), [subjects, seed, cls]);
  const info = classById(cls);

  return (
    <div className="page">
      <PageHead
        eyebrow="Monday to Friday"
        title="Class timetable"
        sub="Build a fresh timetable from this class’s learning areas. Generate again for a new arrangement, then print."
        actions={
          <>
            <button className="btn btn-sm" onClick={() => setSeed((s) => s + 1)}>Generate again</button>
            <button className="btn btn-ink btn-sm" onClick={() => window.print()}>Print</button>
          </>
        }
      />

      <div className="panel no-print">
        <div className="panel-head">
          <div className="toolbar">
            <select value={cls} onChange={(e) => setCls(e.target.value)}>
              {CLASSES.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <span className="badge plain">{info.curriculum}</span>
          </div>
          <span className="label plain">
            {subjects.length} learning areas · {DAYS.length} days · {PERIODS.length} periods
          </span>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>{info.name} · {data.school.term}</h3>
          <span className="label plain">Generated {new Date().toLocaleDateString('en-KE')}</span>
        </div>
        <div className="table-wrap">
          <table className="table timetable">
            <thead>
              <tr>
                <th>Day</th>
                {PERIODS.map((p, i) => (
                  <th key={p} style={isBreak(i) ? { textAlign: 'center' } : undefined}>
                    {isBreak(i) ? BREAKS[i] : `P${PERIOD_NUMBERS[i]}`}
                    <div style={{ fontWeight: 400, fontSize: '0.58rem', letterSpacing: 0 }}>{p}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((day) => (
                <tr key={day}>
                  <td><b>{day.slice(0, 3)}</b></td>
                  {grid[day].map((cell, i) => (
                    <td key={i} className={cell.break ? 'break-cell' : ''} data-label={PERIODS[i]}>
                      {cell.break ? cell.label : <span>{cell.subject}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-2even no-print">
        <div className="panel">
          <div className="panel-head"><h3>Teacher on duty</h3></div>
          <div className="panel-body split-kpi">
            {data.teachers.slice(0, 4).map((t) => (
              <div key={t.id}>
                <b style={{ fontSize: '1rem' }}>{t.name.split(' ')[0]}</b>
                <span>{t.role}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head"><h3>How this is built</h3></div>
          <div className="panel-body" style={{ fontSize: '0.85rem', color: 'var(--ink-2)' }}>
            Somo fills the teaching periods from the class’s learning areas, keeps
            the morning break and lunch fixed, and gives each subject a fair share of the week.
            Generate again for a different arrangement, then print and pin it up.
          </div>
        </div>
      </div>
    </div>
  );
}
