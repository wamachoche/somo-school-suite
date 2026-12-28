import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SiteHeader, SiteFooter, WhatsAppLink } from './Chrome.jsx';
import { money } from '../lib/seed.js';
import PhotoFrame from './PhotoFrame.jsx';

// Honest, product-based facts. No invented customer counts or uptime numbers.
const FACTS = [
  { value: 'CBE', suffix: ' + 8-4-4', label: 'Two curricula in one account' },
  { value: '1', suffix: '', label: 'Record per learner, linked to marks and fees' },
  { value: '4', suffix: '', label: 'Roles: admin, teacher, learner, parent' },
  { value: 'Any', suffix: '', label: 'Data export when you need it' },
];

const TICKER = [
  'CBE · PP1 to Grade 9',
  '8-4-4 · Form 3 & 4',
  'Report cards in one click',
  'M-Pesa fee receipts',
  'Timetables that build themselves',
  'Parent and learner portals',
];

// Twelve features, grouped so the list reads as four plain areas.
const FEATURE_GROUPS = [
  {
    title: 'Academics',
    items: [
      {
        title: 'Learning areas',
        body: 'Keep the right subject list for every level — PP1, primary, junior and senior. Add your own areas when you need them.',
        tag: 'CBE + 8-4-4',
      },
      {
        title: 'Marks and grading',
        body: 'Enter marks by class. Somo turns them into EE / ME / AE / BE or A–E grades with no formulas.',
        tag: 'Auto grading',
      },
      {
        title: 'Report cards',
        body: 'One-page report cards with the school logo, learner photo, a mark table, grades and a term-on-term trend line.',
        tag: 'Print or PDF',
      },
      {
        title: 'Bulk reports',
        body: 'Pick a class, choose a term, get one report per learner. Print the whole stack or send it home as a file.',
        tag: 'One click',
      },
    ],
  },
  {
    title: 'Finance',
    items: [
      {
        title: 'Fee invoices',
        body: 'Raise invoices with item lines, record M-Pesa or bank payments and see each learner’s balance at a glance.',
        tag: 'Ksh, no spreadsheets',
      },
      {
        title: 'Fee statements',
        body: 'A clean statement per learner: every invoice, every payment, every receipt number and the amount still owed.',
        tag: 'Share with parents',
      },
    ],
  },
  {
    title: 'Communication',
    items: [
      {
        title: 'Parent & learner portals',
        body: 'Parents check results and fee balances. Learners see their marks and timetable. Nobody queues at the office.',
        tag: 'Four roles',
      },
      {
        title: 'Announcements',
        body: 'Post fee reminders, exam dates and closing-day notices to the right audience in a few lines.',
        tag: 'School-wide',
      },
    ],
  },
  {
    title: 'Administration',
    items: [
      {
        title: 'Learner records',
        body: 'Add, edit and search full learner files: photos, admission numbers, guardian contacts, class history and notes.',
        tag: 'Core · every plan',
      },
      {
        title: 'Timetable builder',
        body: 'Build a class timetable from your learning areas in seconds. Set the periods, set the breaks, print it.',
        tag: 'Generator',
      },
      {
        title: 'Analytics',
        body: 'See enrolment, fee collection and subject means as plain charts. Spot the class that needs help before exams.',
        tag: 'Live numbers',
      },
      {
        title: 'Teacher records',
        body: 'Keep teachers, their classes and their subjects in one list. Class teachers get their own dashboard.',
        tag: 'Roles included',
      },
    ],
  },
];

const PLANS = [
  {
    id: 'essential',
    name: 'Essential',
    blurb: 'Small schools finding their feet',
    termly: 300,
    annual: 850,
    setup: 8000,
    features: [
      'Learner records',
      'Up to 8 learning areas',
      'Marks entry and auto grading',
      'Basic report cards',
      'Fee tracking',
      'CBE and 8-4-4 support',
      'Parent and learner portals',
      'Announcements',
      'Email support',
    ],
  },
  {
    id: 'standard',
    name: 'Standard',
    blurb: 'Growing schools with full records',
    termly: 480,
    annual: 1350,
    setup: 12000,
    featured: true,
    features: [
      'Everything in Essential',
      'Unlimited learning areas',
      'CSV result upload',
      'Report cards with photos',
      'Bulk report generation',
      'Invoices and fee statements',
      'Timetable generator',
      'Analytics dashboard',
      'Teacher records and dashboards',
      'Priority email support',
    ],
  },
  {
    id: 'premium',
    name: 'Premium',
    blurb: 'Large schools and school groups',
    termly: 750,
    annual: 2100,
    setup: 18000,
    features: [
      'Everything in Standard',
      'Advanced trends and comparisons',
      'Reseller portal',
      'Custom branding',
      'Import and export',
      'Multiple admin accounts',
      'Dedicated account manager',
    ],
  },
];

// Illustrative examples. Named, approved quotes replace these as we get them.
const QUOTES = [
  {
    text: 'Grading used to eat three evenings a term. Now I paste the marks and the report cards are done before I finish my tea. The parents get clean statements too.',
    name: 'Example — class teacher', role: 'Illustrative quote', initials: 'MW',
  },
  {
    text: 'We run both Grade 8 and Form 4. Somo is the first system that did not ask me to choose between CBE and 8-4-4. The fee balances are finally trustworthy.',
    name: 'Example — deputy principal', role: 'Illustrative quote', initials: 'DB',
  },
  {
    text: 'I check my daughter’s marks and my fee balance from my phone. No calling the office on a Monday morning. That alone is worth the price.',
    name: 'Example — parent', role: 'Illustrative quote', initials: 'GK',
  },
];

const PREVIEWS = [
  { src: '/previews/dashboard.png', label: 'School dashboard', note: 'Enrolment, fee collection and mean score at a glance.' },
  { src: '/previews/marks.png', label: 'Marks entry', note: 'Type marks in a class grid. Grades appear as you go.' },
  { src: '/previews/report.png', label: 'Report card', note: 'One page per learner, ready to print or save.' },
  { src: '/previews/fees.png', label: 'Fee statement', note: 'Every invoice, payment and receipt number.' },
  { src: '/previews/learners.png', label: 'Learner records', note: 'Searchable files with guardians and classes.' },
  { src: '/previews/timetable.png', label: 'Timetable', note: 'A full week built from the class learning areas.' },
];

const FAQ = [
  {
    q: 'Which curricula does Somo support?',
    a: 'Somo supports the Competency-Based Curriculum for PP1 to Grade 9, and the 8-4-4 system for Form 3 and Form 4. Each class keeps its own learning areas and its own grading rules, so both can live in one school account.',
  },
  {
    q: 'How does CBE grading work?',
    a: 'You enter a mark out of 100. Somo converts it: 80 and above is EE (Exceeding Expectation), 65–79 is ME (Meeting), 50–64 is AE (Approaching) and below 50 is BE (Below). Means and class positions update as you type. For 8-4-4 classes the same marks become A to E grades.',
  },
  {
    q: 'Can parents pay fees through the platform?',
    a: 'Parents can see the invoice, the payments already made and the balance. The school records M-Pesa or bank payments and Somo issues a receipt number. Direct online collection with Paystack is available on request for Premium schools.',
  },
  {
    q: 'How do teachers upload marks?',
    a: 'Open a class and a term, then type marks straight into the grid — the grade shows immediately. On Standard and Premium you can also download a CSV template, fill it in Excel and upload the whole class at once.',
  },
  {
    q: 'Is our school data safe?',
    a: 'Each school gets its own workspace. Roles decide what a person can see: admins see everything, teachers see the learners and classes in the school, parents see their linked learner. You can export your data at any time, and you can ask us to delete a workspace. Read Data & security for the details. We do not claim certifications or backups that we cannot show.',
  },
  {
    q: 'Does Somo work on a phone?',
    a: 'Yes. The site is built for small screens first. Teachers mark on a tablet, parents check results on a phone and the office works on a laptop — the same account, the same numbers.',
  },
  {
    q: 'How do I start?',
    a: 'Create the school workspace, add classes and learning areas, then invite teachers. Most schools finish setup in an afternoon. The demo account is filled with sample data so you can try every screen before you decide.',
  },
];

function HeroArt() {
  return (
    <div className="hero-art">
      <div className="sheet-back" />
      <div className="sheet">
        <div className="sheet-head">
          <div>
            <span className="label">Term 2 · 2026</span>
            <div className="sheet-title">Grade 8 · Report</div>
          </div>
          <span className="badge plain">CBE</span>
        </div>
        <div className="sheet-row">
          <span>Mathematics</span>
          <span className="row" style={{ gap: '0.5rem' }}>
            <span className="mini-bar"><i style={{ width: '82%' }} /></span>
            <b style={{ width: 30, textAlign: 'right' }}>82</b>
          </span>
        </div>
        <div className="sheet-row">
          <span>Integrated Science</span>
          <span className="row" style={{ gap: '0.5rem' }}>
            <span className="mini-bar"><i style={{ width: '74%' }} /></span>
            <b style={{ width: 30, textAlign: 'right' }}>74</b>
          </span>
        </div>
        <div className="sheet-row">
          <span>English</span>
          <span className="row" style={{ gap: '0.5rem' }}>
            <span className="mini-bar"><i style={{ width: '68%' }} /></span>
            <b style={{ width: 30, textAlign: 'right' }}>68</b>
          </span>
        </div>
        <div className="sheet-row">
          <span>Kiswahili</span>
          <span className="row" style={{ gap: '0.5rem' }}>
            <span className="mini-bar"><i style={{ width: '59%' }} /></span>
            <b style={{ width: 30, textAlign: 'right' }}>59</b>
          </span>
        </div>
        <div className="sheet-row">
          <span>Creative Arts</span>
          <span className="row" style={{ gap: '0.5rem' }}>
            <span className="mini-bar"><i style={{ width: '91%' }} /></span>
            <b style={{ width: 30, textAlign: 'right' }}>91</b>
          </span>
        </div>
        <div className="sheet-foot">
          <span>MEAN 74.8 · ME</span>
          <span>Fee balance: Ksh 4,500</span>
        </div>
      </div>
      <div className="stamp">
        <div>
          <b>ME</b>
          VERIFIED
          <br />
          TERM 2
        </div>
      </div>
      <PhotoFrame
        name="hero"
        scene="classroom"
        alt="An empty classroom with a green chalkboard and wooden desks"
        className="photo-hero"
      />
    </div>
  );
}

const GALLERY = [
  { file: 'life-courtyard', cls: 'g-tall', caption: 'Break time', alt: 'Learners in school uniform on the open balconies and courtyard of a three-storey school building' },
  { file: 'life-sunset', cls: '', caption: 'End of the day', alt: 'A school building courtyard under an orange and pink sunset sky' },
  { file: 'life-yard', cls: '', caption: 'Between lessons', alt: 'A yellow school building with balconies around a courtyard and a pine tree' },
  { file: 'life-classroom', cls: '', caption: 'Ready for class', alt: 'A bright classroom with rows of wooden desks and a chalkboard' },
  { file: 'life-graduation', cls: '', caption: 'Graduation', alt: 'Graduates in gowns throwing their caps into a blue sky' },
];

function Pricing() {
  const [mode, setMode] = useState('annual');
  const [learners, setLearners] = useState(320);

  const perLearner = (plan) => (mode === 'annual' ? plan.annual : plan.termly);
  const period = mode === 'annual' ? 'year' : 'term';
  const recommended =
    learners <= 150 ? 'essential' : learners <= 700 ? 'standard' : 'premium';
  const chosen = PLANS.find((p) => p.id === recommended);

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1.4rem' }}>
        <div className="price-toggle">
          <button className={mode === 'annual' ? 'on' : ''} aria-pressed={mode === 'annual'} onClick={() => setMode('annual')}>
            Annual
          </button>
          <button className={mode === 'termly' ? 'on' : ''} aria-pressed={mode === 'termly'} onClick={() => setMode('termly')}>
            Termly
          </button>
        </div>
        <span className="label plain">Pricing calculator</span>
      </div>

      <div className="calc-panel">
        <div>
          <h3>What would {learners} learners cost?</h3>
          <p>Move the slider. We pick the plan that fits and show the total.</p>
          <div className="slider-wrap">
            <input
              type="range"
              min="10"
              max="2000"
              step="10"
              value={learners}
              onChange={(e) => setLearners(Number(e.target.value))}
              aria-label="Number of learners"
            />
            <div className="row" style={{ justifyContent: 'space-between', marginTop: '0.4rem', fontSize: '0.72rem', fontFamily: 'var(--mono)', opacity: 0.7 }}>
              <span>10</span>
              <span>1,000</span>
              <span>2,000</span>
            </div>
          </div>
        </div>
        <div className="calc-out">
          <b>{money(learners * perLearner(chosen))}</b>
          <span>
            per {period} · {chosen.name} plan
          </span>
          <span style={{ marginTop: '0.6rem', textTransform: 'none', letterSpacing: 0 }}>
            {money(perLearner(chosen))} per learner per {period}
          </span>
        </div>
      </div>

      <div className="plans">
        {PLANS.map((plan) => (
          <div key={plan.id} className={`plan ${plan.featured ? 'featured' : ''}`}>
            <div className="plan-top">
              <h3>{plan.name}</h3>
              {plan.featured && <span className="badge-plan">Best value</span>}
            </div>
            <p style={{ fontSize: '0.83rem', color: plan.featured ? 'rgba(244,255,250,0.7)' : 'var(--muted)' }}>
              {plan.blurb}
            </p>
            <div className="price">
              {money(perLearner(plan))}
              <small> / learner / {period}</small>
            </div>
            <div className="setup">One-time setup: {money(plan.setup)}</div>
            <ul>
              {plan.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <div className="plan-actions">
                              <Link to="/register" className={`btn ${plan.featured ? 'btn-coral' : 'btn-ink'} btn-block`}>
                Create your school account
              </Link>
              <WhatsAppLink
                className="btn btn-block"
                label="Chat on WhatsApp"
                text={`Hello Somo, I would like to ask about the ${plan.name} plan.`}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="pay-note">
        <span>Prices in Ksh, per learner</span>
        <span>M-Pesa · Card · Bank transfer</span>
        <span>Free data export, always</span>
      </div>
      <p className="calc-note">
        The calculator gives an estimate only. The final quote depends on the
        plan you choose and the learner count we confirm with you.
      </p>
    </>
  );
}

export default function Landing() {
  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <span className="hero-kicker">
                <i /> School platform for Kenya
              </span>
              <h1>
                Every learner.
                <br />
                Every mark.
                <br />
                <em>One calm place.</em>
              </h1>
              <p className="hero-sub">
                Somo keeps learners, learning areas, marks, report cards, fees
                and timetables together. Built for CBE and 8-4-4 schools, from
                the office to the last parent on a phone.
              </p>
              <div className="hero-actions">
                <Link to="/login" className="btn btn-ink">
                  Open the live demo →
                </Link>
                <Link to="/register" className="btn">
                  Register a school
                </Link>
              </div>
              <p className="hero-note">
                <b>Built for CBE &amp; 8-4-4</b> · Setup in one afternoon · Email and WhatsApp support
              </p>
            </div>
            <HeroArt />
          </div>
        </section>

        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {[0, 1].map((k) => (
              <span key={k}>
                {TICKER.map((t) => (
                  <span key={t} style={{ display: 'inline' }}>{t}</span>
                ))}
              </span>
            ))}
          </div>
        </div>

        <section className="stats-band">
          <div className="container">
            {FACTS.map((s) => (
              <div className="stat-cell" key={s.label}>
                <b>{s.value}<em>{s.suffix}</em></b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="section" id="screens">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="label">See it in action</span>
                <h2>Real screens from the demo workspace.</h2>
              </div>
              <p>
                These are screenshots of the sample school that opens from the
                demo. Open it and use every screen yourself.
              </p>
            </div>
            <div className="preview-grid">
              {PREVIEWS.map((p) => (
                <figure
                  className="preview-card"
                  key={p.label}
                  data-lightbox="screens"
                  data-cursor="view"
                  data-caption={`${p.label} · ${p.note}`}
                  tabIndex={0}
                  role="button"
                  aria-label={`Open screen: ${p.label}`}
                >
                  <img src={p.src} alt={`${p.label} screen in the Somo demo`} loading="lazy" />
                  <figcaption>
                    <b>{p.label}</b>
                    <span>{p.note}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="pathway-band">
              <div className="pathway-copy">
                <span className="label">Free guidance tool</span>
                <h2>Which senior pathway fits this learner?</h2>
                <p>
                  Answer a few questions about interests and Junior School
                  marks. Somo matches the learner to STEM, Social Sciences, or
                  Arts &amp; Sports Science — with a reason, not a guess.
                </p>
                <Link to="/pathway-finder" className="btn btn-coral">
                  Try the pathway finder
                </Link>
              </div>
              <div className="pathway-art">
                <div className="path-pill">
                  STEM <b>matches with Science &amp; Maths</b>
                </div>
                <div className="path-pill hot">
                  Social Sciences <b>strongest fit</b>
                </div>
                <div className="path-pill">
                  Arts &amp; Sports Science <b>creative streak</b>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section section-alt" id="platform">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="label">The platform</span>
                <h2>Everything the office, the staffroom and the parents need.</h2>
              </div>
              <p>
                Four groups of tools, one record per learner. No more double
                entry, no more missing report cards, no more fee books that do
                not add up.
              </p>
            </div>
            {FEATURE_GROUPS.map((group) => (
              <div className="feature-group" key={group.title}>
                <h3 className="feature-group-title">{group.title}</h3>
                <div className="feature-grid">
                  {group.items.map((f) => (
                    <article className="feature" key={f.title}>
                      <h4>{f.title}</h4>
                      <p>{f.body}</p>
                      <span className="tag">{f.tag}</span>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="label">How it works</span>
                <h2>From paper to a working school in three steps.</h2>
              </div>
              <p>Most schools are live by the end of the first afternoon.</p>
            </div>
            <div className="steps">
              <div className="step">
                <PhotoFrame
                  name="step-setup"
                  scene="office"
                  alt="A school building with open balconies around a courtyard tree"
                  className="photo-step"
                />
                <span className="big">01</span>
                <h3>Set up the school</h3>
                <p>
                  Register the school, add classes and learning areas, set the
                  term dates and invite the teachers.
                </p>
              </div>
              <div className="step">
                <PhotoFrame
                  name="step-marks"
                  scene="marks"
                  alt="Marked exam papers with scores written in red pen"
                  className="photo-step"
                />
                <span className="big">02</span>
                <h3>Enter the marks</h3>
                <p>
                  Teachers type marks into the grid or upload a CSV. Somo
                  converts them to CBE or 8-4-4 grades as they go.
                </p>
              </div>
              <div className="step">
                <PhotoFrame
                  name="step-home"
                  scene="phone"
                  alt="Graduates throwing their caps into the air at sunset"
                  className="photo-step"
                />
                <span className="big">03</span>
                <h3>Send it home</h3>
                <p>
                  Print report cards and fee statements. Parents and learners
                  sign in to see the same numbers on their own phones.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="section section-alt" id="pricing">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="label">Pricing</span>
                <h2>Pay for learners, not for confusion.</h2>
              </div>
              <p>
                Every plan includes CBE and 8-4-4, free updates and a real person
                to email. Cancel at the end of any term. Prices are estimates
                until we confirm your learner count in writing.
              </p>
            </div>
            <Pricing />
          </div>
        </section>

        <section className="section">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="label">From schools</span>
                <h2>Quiet software that teachers actually use.</h2>
              </div>
              <p>
                Illustrative examples, not real customer quotes. We publish
                named testimonials only with written permission.
              </p>
            </div>
            <div className="quotes">
              {QUOTES.map((q) => (
                <div className="quote" key={q.name}>
                  <span className="qm">“</span>
                  <p>{q.text}</p>
                  <div className="who">
                    <span className="avatar">{q.initials}</span>
                    <div>
                      <b>{q.name}</b>
                      <span>{q.role}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section section-alt" id="faq">
          <div className="container">
            <div className="faq-grid">
              <div>
                <span className="label">Questions</span>
                <h2 style={{ fontSize: 'clamp(2rem, 3.6vw, 2.8rem)', margin: '0.6rem 0 1rem' }}>
                  Asked in every staffroom.
                </h2>
                <p style={{ color: 'var(--ink-2)', maxWidth: 340 }}>
                  Still unsure? Send an email or a WhatsApp message. A person
                  answers, not a bot.
                </p>
                <div style={{ marginTop: '1.4rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <WhatsAppLink className="btn btn-ink" label="Chat on WhatsApp" />
                </div>
              </div>
              <div>
                {FAQ.map((item) => (
                  <details className="faq-item" key={item.q}>
                    <summary>{item.q}</summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="banner-section">
          <div className="container">
            <div className="section-head">
              <div>
                <span className="label">Built around the school day</span>
                <h2>From the staffroom to the courtyard.</h2>
              </div>
              <p>
                Stock pictures of schools, not Somo customers. Somo is built for
                ordinary days like these.
              </p>
            </div>
            <div className="gallery">
              <PhotoFrame
                name="campus"
                scene="campus"
                alt="A school lawn with picnic tables beside brick buildings"
                className="g-wide"
                lightbox="gallery"
                caption="The school lawn"
              />
              {GALLERY.map((g) => (
                <figure
                  className={`photo g-tile ${g.cls}`}
                  key={g.file}
                  data-lightbox="gallery"
                  data-cursor="view"
                  data-caption={g.caption}
                  tabIndex={0}
                  role="button"
                  aria-label={`Open photo: ${g.caption}`}
                >
                  <img src={`/photos/${g.file}.jpg`} alt={g.alt} loading="lazy" decoding="async" />
                  <figcaption>{g.caption}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section className="cta-band">
          <div className="cta-star" />
          <div className="container">
            <div>
              <span className="label" style={{ color: 'rgba(244,255,250,0.6)' }}>
                Ready when you are
              </span>
              <h2 style={{ marginTop: '0.7rem' }}>
                A calmer term starts <em>today.</em>
              </h2>
              <p>
                Open the demo school and try every screen with real sample data.
                No password, no sign-up, no card.
              </p>
            </div>
            <div className="row">
              <Link to="/login" className="btn btn-coral">
                Open the live demo
              </Link>
              <Link to="/register" className="btn" style={{ background: 'transparent', color: 'var(--paper)', borderColor: 'var(--paper)' }}>
                Register a school
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
