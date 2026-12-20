import { useMemo, useState } from 'react';
import { useStore, allSubjects } from '../lib/store.jsx';
import { CLASSES, classById } from '../lib/seed.js';
import { PageHead } from './ui.jsx';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const PERIODS = [
  '8:00 – 8:40',
  '8:40 – 9:20',
  '9:20 – 10:00',
  '10:00 – 10:30',
  '10:30 – 11:10',
  '11:10 – 11:50',
  '11:50 – 12:30',
  '12:30 – 2:00',
  '2:00 – 2:40',
];
const BREAKS = { 3: 'Break', 7: 'Lunch' };
const isBreak = (i) => Object.prototype.hasOwnProperty.call(BREAKS, i);
const PERIOD_NUMBERS = PERIODS.map((_, i) => {
  if (isBreak(i)) return null;
  return i + 1 - Object.keys(BREAKS).filter((k) => Number(k) < i).length;
});

function buildTimetable(subjects, seed) {
  let a = seed >>> 0;
  const rand = () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const teachingSlots = PERIODS.map((_, i) => i).filter((i) => !isBreak(i));
  const pool = [...subjects];
  // Every subject gets at least two slots before we repeat.
  const bag = [];
  while (bag.length < teachingSlots.length) {
    const shuffled = [...pool].sort(() => rand() - 0.5);
    bag.push(...shuffled);
  }

  const grid = {};
  let cursor = 0;
  DAYS.forEach((day) => {
    grid[day] = PERIODS.map((_, i) => {
      if (isBreak(i)) return { break: true, label: BREAKS[i] };
      const subject = bag[cursor % bag.length];
      cursor += 1;
      return { subject };
    });
  });
  return grid;
}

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
