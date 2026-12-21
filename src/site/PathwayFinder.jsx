import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SiteHeader } from './Chrome.jsx';

const GROUPS = [
  {
    id: 'stem',
    name: 'STEM',
    color: '#e4572e',
    items: [
      { id: 'sci', label: 'Scientific inquiry' },
      { id: 'tech', label: 'Technology & devices' },
      { id: 'eng', label: 'Engineering & building' },
      { id: 'math', label: 'Numbers & patterns' },
      { id: 'health', label: 'Health & the body' },
      { id: 'env', label: 'Climate & conservation' },
      { id: 'space', label: 'Space & astronomy' },
      { id: 'robots', label: 'Robotics & automation' },
      { id: 'code', label: 'Programming & apps' },
      { id: 'data', label: 'Data & AI' },
    ],
  },
  {
    id: 'social',
    name: 'Social Sciences',
    color: '#37503a',
    items: [
      { id: 'behaviour', label: 'Why people decide' },
      { id: 'issues', label: 'Poverty & rights' },
      { id: 'law', label: 'Law & politics' },
      { id: 'history', label: 'History & culture' },
      { id: 'econ', label: 'Money & trade' },
      { id: 'stories', label: 'Telling stories' },
      { id: 'land', label: 'Land & the planet' },
      { id: 'global', label: 'World affairs' },
      { id: 'biz', label: 'Business & enterprise' },
    ],
  },
  {
    id: 'arts',
    name: 'Arts & Sports Science',
    color: '#dfa83a',
    items: [
      { id: 'music', label: 'Music & performance' },
      { id: 'visual', label: 'Drawing & fine art' },
      { id: 'drama', label: 'Drama & stage' },
      { id: 'sport', label: 'Sport & fitness' },
      { id: 'coach', label: 'Coaching & strategy' },
      { id: 'writing', label: 'Creative writing' },
      { id: 'speak', label: 'Public speaking' },
      { id: 'design', label: 'Digital design' },
      { id: 'outdoor', label: 'Outdoor work' },
    ],
  },
];

const AREAS = [
  { id: 'eng', name: 'English' },
  { id: 'kis', name: 'Kiswahili' },
  { id: 'mat', name: 'Mathematics' },
  { id: 'sci', name: 'Integrated Science' },
  { id: 'soc', name: 'Social Studies' },
  { id: 'cre', name: 'CRE / IRE' },
  { id: 'pre', name: 'Pre-Technical Studies' },
  { id: 'agr', name: 'Agriculture & Nutrition' },
  { id: 'art', name: 'Creative Arts & Sports' },
];

const LEVELS = [
  { id: 'EE', label: 'EE', points: 4 },
  { id: 'ME', label: 'ME', points: 3 },
  { id: 'AE', label: 'AE', points: 2 },
  { id: 'BE', label: 'BE', points: 1 },
];

const WEIGHTS = {
  stem: { mat: 2, sci: 2, pre: 1.2, eng: 0.6, agr: 0.5, soc: 0.2, cre: 0.1, kis: 0.2, art: 0.2 },
  social: { eng: 1.6, kis: 1.3, soc: 1.8, cre: 1.1, mat: 0.5, sci: 0.3, agr: 0.2, pre: 0.2, art: 0.3 },
  arts: { art: 2.2, eng: 1.1, kis: 1, agr: 0.4, soc: 0.4, mat: 0.2, sci: 0.3, pre: 0.4, cre: 0.3 },
};

const PATHWAYS = {
  stem: {
    name: 'STEM',
    line: 'Science, numbers and how things work',
    blurb:
      'You lean toward evidence, systems and making things. The STEM pathway keeps Mathematics and Integrated Science at the centre, then lets you pick applied or pure science subjects.',
    subjects: [
      'Mathematics',
      'Integrated Science / Biology',
      'Chemistry or Physics',
      'Pre-Technical Studies',
      'Computer Studies',
      'English',
    ],
    careers: [
      { name: 'Software developer', tags: ['code', 'tech', 'data', 'math'] },
      { name: 'Data analyst', tags: ['data', 'math', 'code'] },
      { name: 'Mechanical engineer', tags: ['eng', 'robots', 'math'] },
      { name: 'Doctor or nurse', tags: ['health', 'sci'] },
      { name: 'Environmental scientist', tags: ['env', 'sci', 'outdoor'] },
      { name: 'Electrical technician', tags: ['robots', 'tech', 'eng'] },
      { name: 'Research scientist', tags: ['sci', 'space', 'math'] },
      { name: 'Pilot or aviation officer', tags: ['space', 'tech', 'math'] },
    ],
  },
  social: {
    name: 'Social Sciences',
    line: 'People, language and how society works',
    blurb:
      'You lean toward people, language and the way the world is run. Social Sciences builds on English, Kiswahili and Social Studies, then adds business or humanities subjects.',
    subjects: [
      'English',
      'Kiswahili',
      'Social Studies / History',
      'Geography',
      'Business Studies',
      'CRE / IRE',
    ],
    careers: [
      { name: 'Lawyer', tags: ['law', 'issues', 'speak'] },
      { name: 'Journalist', tags: ['stories', 'speak', 'issues'] },
      { name: 'Teacher', tags: ['stories', 'history', 'behaviour'] },
      { name: 'Economist', tags: ['econ', 'math', 'global'] },
      { name: 'Human rights officer', tags: ['issues', 'law', 'global'] },
      { name: 'Business owner', tags: ['biz', 'econ', 'speak'] },
      { name: 'Diplomat', tags: ['global', 'law', 'stories'] },
      { name: 'Tour guide or hotel manager', tags: ['land', 'stories', 'biz'] },
    ],
  },
  arts: {
    name: 'Arts & Sports Science',
    line: 'Making, moving and performing',
    blurb:
      'You lean toward creating, performing and moving. Arts & Sports Science puts Creative Arts and Sports first, with language and a science subject to keep every door open.',
    subjects: [
      'Creative Arts & Sports',
      'English',
      'Kiswahili',
      'Music or Fine Art',
      'Agriculture & Nutrition',
      'Integrated Science',
    ],
    careers: [
      { name: 'Graphic or UI designer', tags: ['design', 'visual', 'tech'] },
      { name: 'Musician or producer', tags: ['music', 'writing'] },
      { name: 'Actor or director', tags: ['drama', 'speak', 'writing'] },
      { name: 'Sports coach', tags: ['coach', 'sport'] },
      { name: 'Physiotherapist', tags: ['sport', 'health', 'coach'] },
      { name: 'Sports journalist', tags: ['sport', 'stories', 'speak'] },
      { name: 'Fashion or product designer', tags: ['visual', 'design', 'writing'] },
      { name: 'Outdoor activities leader', tags: ['outdoor', 'sport', 'coach'] },
    ],
  },
};

const ALL_INTERESTS = GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, path: g.id })));

const initialGrades = Object.fromEntries(AREAS.map((a) => [a.id, 'ME']));

function calc(selected, grades) {
  const raw = {};
  Object.keys(PATHWAYS).forEach((path) => {
    const picks = selected.filter((id) => ALL_INTERESTS.find((i) => i.id === id)?.path === path);
    const weights = WEIGHTS[path];
    let weighted = 0;
    let weightSum = 0;
    Object.entries(weights).forEach(([area, w]) => {
      const level = LEVELS.find((l) => l.id === grades[area]) || LEVELS[1];
      weighted += ((level.points - 1) / 3) * w;
      weightSum += w;
    });
    const gradeScore = weightSum ? weighted / weightSum : 0;
    raw[path] = picks.length * 1.1 + gradeScore * 2.6 + 0.15;
  });
  const stem = Math.round((raw.stem / (raw.stem + raw.social + raw.arts)) * 100);
  const social = Math.round((raw.social / (raw.stem + raw.social + raw.arts)) * 100);
  const arts = 100 - stem - social;
  return { stem, social, arts };
}

const bestPath = (fits) =>
  Object.keys(fits).sort((a, b) => fits[b] - fits[a])[0];

function Ring({ value, label }) {
  const r = 64;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring">
      <svg width="160" height="160" viewBox="0 0 160 160">
        <circle cx="80" cy="80" r={r} fill="none" stroke="var(--paper-2)" strokeWidth="13" />
        <circle
          cx="80"
          cy="80"
          r={r}
          fill="none"
          stroke="var(--coral)"
          strokeWidth="13"
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`}
        />
      </svg>
      <div className="ring-label">
        <div>
          <b>{value}%</b>
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
}

export default function PathwayFinder() {
  const [step, setStep] = useState(1);
  const [selected, setSelected] = useState([]);
  const [grades, setGrades] = useState(initialGrades);

  const fits = useMemo(() => calc(selected, grades), [selected, grades]);
  const winner = bestPath(fits);
  const info = PATHWAYS[winner];

  const toggle = (id) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const matchedCareers = useMemo(() => {
    const mine = selected.filter((id) => ALL_INTERESTS.find((i) => i.id === id)?.path === winner);
    const scored = info.careers
      .map((c) => ({ ...c, score: c.tags.filter((t) => mine.includes(t)).length }))
      .sort((a, b) => b.score - a.score);
    return scored.filter((c) => c.score > 0).slice(0, 5).length
      ? scored.filter((c) => c.score > 0).slice(0, 5)
      : scored.slice(0, 4);
  }, [selected, winner, info]);

  const restart = () => {
    setSelected([]);
    setGrades(initialGrades);
    setStep(1);
  };

  return (
    <>
      <div className="no-print">
        <SiteHeader />
      </div>
      <main className="finder-page">
        <div className="container">
          <div className="finder-top">
            <div>
              <span className="label">Career guidance · free tool</span>
              <h1>
                Find the right <em>senior pathway.</em>
              </h1>
              <p>
                Pick what excites the learner, then set the Junior School marks.
                We compare all three pathways and show why one fits best.
              </p>
            </div>
            <Link to="/" className="btn btn-sm">← Back to Somo</Link>
          </div>

          <div className="stepper">
            <button className={step === 1 ? 'on' : step > 1 ? 'done' : ''} aria-current={step === 1 ? 'step' : undefined} onClick={() => setStep(1)}>
              <b>1</b> Interests
            </button>
            <button className={step === 2 ? 'on' : step > 2 ? 'done' : ''} aria-current={step === 2 ? 'step' : undefined} onClick={() => setStep(2)}>
              <b>2</b> Marks
            </button>
            <button className={step === 3 ? 'on' : ''} aria-current={step === 3 ? 'step' : undefined} onClick={() => selected.length && setStep(3)}>
              <b>3</b> Result
            </button>
          </div>

          <div className="finder-card">
            {step === 1 && (
              <>
                <h2>What excites this learner?</h2>
                <p className="hint">
                  Choose up to 5. There are no wrong answers — follow the things
                  they would do for free on a Saturday.
                </p>
                {GROUPS.map((g) => (
                  <div className="chip-group" key={g.id}>
                    <h3>
                      <span className="dot" style={{ background: g.color }} />
                      {g.name}
                    </h3>
                    <div className="chips">
                      {g.items.map((item) => (
                        <button
                          key={item.id}
                          className={`chip ${selected.includes(item.id) ? 'on' : ''}`}
                          aria-pressed={selected.includes(item.id)}
                          onClick={() => toggle(item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="finder-actions">
                  <span className="count">{selected.length} of 5 selected</span>
                  <button className="btn btn-ink" disabled={!selected.length} onClick={() => setStep(2)}>
                    Next: marks →
                  </button>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <h2>How are the Junior School marks?</h2>
                <p className="hint">
                  Use the latest CBE levels for the nine core learning areas.
                  This shows where the learner is strong today.
                </p>
                <div className="grade-rows">
                  {AREAS.map((a) => (
                    <div className="grade-row" key={a.id}>
                      <b>{a.name}</b>
                      <div className="seg">
                        {LEVELS.map((l) => (
                          <button
                            key={l.id}
                            className={grades[a.id] === l.id ? 'on' : ''}
                            aria-pressed={grades[a.id] === l.id}
                            onClick={() => setGrades((g) => ({ ...g, [a.id]: l.id }))}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="finder-actions">
                  <button className="btn" onClick={() => setStep(1)}>← Back</button>
                  <button className="btn btn-ink" onClick={() => setStep(3)}>
                    See the result →
                  </button>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="result-hero">
                  <Ring value={fits[winner]} label="best fit" />
                  <div>
                    <span className="label">Recommended pathway</span>
                    <h2>
                      {info.name} — <em>{info.line}.</em>
                    </h2>
                    <p>{info.blurb}</p>
                  </div>
                </div>

                <div className="fit-bars">
                  {['stem', 'social', 'arts'].map((p) => (
                    <div className="fit" key={p}>
                      <span>{PATHWAYS[p].name}</span>
                      <span className="track"><i style={{ width: `${fits[p]}%` }} /></span>
                      <b>{fits[p]}%</b>
                    </div>
                  ))}
                </div>

                <div className="result-cols">
                  <div className="result-box">
                    <h3>Careers that match the interests</h3>
                    <div className="career-tags">
                      {matchedCareers.map((c) => (
                        <span key={c.name}>{c.name}</span>
                      ))}
                    </div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: '0.9rem' }}>
                      These are starting points, not limits. Senior school keeps
                      many doors open.
                    </p>
                  </div>
                  <div className="result-box subjects">
                    <h3>Subjects to plan for</h3>
                    <ul>
                      {info.subjects.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="finder-actions">
                  <button className="btn" onClick={restart}>Start again</button>
                  <div className="row">
                    <Link to="/register" className="btn btn-ink">
                      Track this learner in Somo →
                    </Link>
                  </div>
                </div>
                <p style={{ marginTop: '1rem', fontSize: '0.78rem', color: 'var(--muted)' }}>
                  This is guidance, not a placement decision. Confirm the final
                  pathway with the school and the learner’s family.
                </p>
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
