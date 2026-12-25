import { defaultMins, gradeFromMins } from './grading.js';
// Sample school data, grade rules and helpers.

export const CLASSES = [
  { id: 'g7', name: 'Grade 7', level: 'Junior', curriculum: 'CBE' },
  { id: 'g8', name: 'Grade 8', level: 'Junior', curriculum: 'CBE' },
  { id: 'g9', name: 'Grade 9', level: 'Junior', curriculum: 'CBE' },
  { id: 'f3', name: 'Form 3', level: 'Senior', curriculum: '8-4-4' },
  { id: 'f4', name: 'Form 4', level: 'Senior', curriculum: '8-4-4' },
];

export const SUBJECTS = {
  CBE: [
    'English',
    'Kiswahili',
    'Mathematics',
    'Integrated Science',
    'Social Studies',
    'CRE / IRE',
    'Pre-Technical Studies',
    'Agriculture & Nutrition',
    'Creative Arts & Sports',
  ],
  '8-4-4': [
    'English',
    'Kiswahili',
    'Mathematics',
    'Biology',
    'Chemistry',
    'Physics',
    'History & Government',
    'Geography',
    'CRE',
    'Business Studies',
  ],
};

export const TERMS = ['Term 1', 'Term 2', 'Term 3'];

// The marks that earn each grade. A school can change them (see grading.js);
// the built-in scales apply until its own are loaded.
let schoolScales = {};
export const setGradeScales = (scales) => {
  schoolScales = scales && typeof scales === 'object' ? scales : {};
};
export const getGradeScale = (curriculum) => ({ ...defaultMins(curriculum), ...(schoolScales[curriculum] || {}) });

export const cbeGrade = (pct) => {
  if (pct === null || pct === undefined || pct === '') return '–';
  return gradeFromMins('CBE', schoolScales.CBE, pct);
};

export const CBE_LABEL = {
  EE: 'Exceeding Expectation',
  ME: 'Meeting Expectation',
  AE: 'Approaching Expectation',
  BE: 'Below Expectation',
  '–': 'No mark',
};

export const kcseGrade = (pct) => {
  if (pct === null || pct === undefined || pct === '') return '–';
  return gradeFromMins('8-4-4', schoolScales['8-4-4'], pct);
};

export const gradeOf = (curriculum, pct) =>
  curriculum === 'CBE' ? cbeGrade(pct) : kcseGrade(pct);

export const money = (n) =>
  'Ksh ' + Math.round(Number(n) || 0).toLocaleString('en-KE');

export const classById = (id) => CLASSES.find((c) => c.id === id) || CLASSES[0];

export const subjectsFor = (classId) => SUBJECTS[classById(classId).curriculum];

// Small deterministic random so the demo data never changes.
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FEMALE = [
  'Amina', 'Cynthia', 'Esther', 'Grace', 'Irene', 'Lydia', 'Nancy', 'Pauline',
  'Ruth', 'Tabitha', 'Winnie', 'Zawadi', 'Mercy', 'Faith', 'Joy', 'Naomi',
];
const MALE = [
  'Brian', 'David', 'Felix', 'Hassan', 'Joseph', 'Kevin', 'Meshack', 'Oscar',
  'Samuel', 'Victor', 'Collins', 'Dennis', 'Elijah', 'George', 'Isaac', 'Moses',
];
const LAST = [
  'Achieng', 'Mutua', 'Kiptoo', 'Njoroge', 'Wanjala', 'Odhiambo', 'Chebet',
  'Omondi', 'Kamau', 'Wekesa', 'Muthoni', 'Barasa', 'Nyambura', 'Karanja',
  'Atieno', 'Kiplagat', 'Mwende', 'Njeri', 'Chirchir', 'Onyango',
];

export function seedData() {
  const rand = rng(20261219);
  const learners = [];
  const assessments = {};
  const invoices = [];

  let admNo = 1;
  CLASSES.forEach((cls, ci) => {
    const count = ci === 0 ? 4 : 4;
    for (let i = 0; i < count; i += 1) {
      const gender = rand() > 0.5 ? 'F' : 'M';
      const pool = gender === 'F' ? FEMALE : MALE;
      const first = pool[Math.floor(rand() * pool.length)];
      const last = LAST[Math.floor(rand() * LAST.length)];
      const id = `l${ci}${i}`;
      const ability = 44 + Math.floor(rand() * 42);
      learners.push({
        id,
        adm: `SOM/26/${String(admNo).padStart(3, '0')}`,
        name: `${first} ${last}`,
        cls: cls.id,
        gender,
        guardian: `${rand() > 0.5 ? 'Mr.' : 'Mrs.'} ${last}`,
        phone: '07' + String(10 + Math.floor(rand() * 89)) + String(100000 + Math.floor(rand() * 899999)),
        joined: 2023 + (ci % 2),
        active: true,
      });
      admNo += 1;

      subjectsFor(cls.id).forEach((subject) => {
        const key = `${id}|${subject}`;
        assessments[key] = {};
        TERMS.forEach((term, ti) => {
          const drift = (rand() - 0.4) * 14 + ti * 2;
          const score = Math.max(24, Math.min(97, Math.round(ability + drift)));
          assessments[key][term] = score;
        });
      });

      const total = cls.curriculum === 'CBE' ? 22500 : 28500;
      const payments = [];
      const firstPay = Math.round(total * (0.35 + rand() * 0.5));
      payments.push({
        id: `${id}-p1`,
        amount: firstPay,
        date: '2026-05-14',
        method: 'M-Pesa',
        ref: 'QK' + Math.floor(100000 + rand() * 899999),
      });
      if (rand() > 0.55) {
        payments.push({
          id: `${id}-p2`,
          amount: Math.round((total - firstPay) * (0.4 + rand() * 0.6)),
          date: '2026-07-02',
          method: 'Bank',
          ref: 'BN' + Math.floor(100000 + rand() * 899999),
        });
      }
      invoices.push({
        id: `inv-${id}`,
        learnerId: id,
        term: 'Term 2 · 2026',
        items: [
          { desc: 'Tuition', amount: total - 4500 },
          { desc: 'Activity & lunch', amount: 4500 },
        ],
        total,
        payments,
      });
    }
  });

  const teachers = [
    { id: 't1', name: 'Miriam Wanjiku', role: 'Class Teacher', classes: ['g7'], subjects: ['English'] },
    { id: 't2', name: 'Tom Odhiambo', role: 'Subject Teacher', classes: ['g7', 'g8', 'g9'], subjects: ['Mathematics'] },
    { id: 't3', name: 'Sofia Ali', role: 'Class Teacher', classes: ['g8'], subjects: ['Integrated Science'] },
    { id: 't4', name: 'Peter Kimani', role: 'Subject Teacher', classes: ['g7', 'g8', 'g9', 'f3', 'f4'], subjects: ['Creative Arts & Sports'] },
    { id: 't5', name: 'Rose Chelimo', role: 'Class Teacher', classes: ['g9'], subjects: ['Kiswahili'] },
    { id: 't6', name: 'Daniel Barasa', role: 'Class Teacher', classes: ['f3'], subjects: ['Chemistry'] },
    { id: 't7', name: 'Anne Mutheu', role: 'Class Teacher', classes: ['f4'], subjects: ['History & Government'] },
  ];

  const announcements = [
    {
      id: 'a1',
      title: 'Term 2 closing date moved to 8 August',
      body: 'Following the County Education Board circular, the term closes one week early. Report cards will be issued on the final day.',
      date: '2026-07-21',
      audience: 'All',
    },
    {
      id: 'a2',
      title: 'Form 4 mock exams start Monday',
      body: 'Mocks run from Monday 27 July to Friday 7 August. Morning papers start at 8:00 am sharp.',
      date: '2026-07-18',
      audience: 'Learners & Parents',
    },
    {
      id: 'a3',
      title: 'Fee balance reminder',
      body: 'Please clear the Term 2 balance before closing day. Pay through M-Pesa paybill 445500, account = admission number.',
      date: '2026-07-15',
      audience: 'Parents',
    },
    {
      id: 'a4',
      title: 'Science fair winners',
      body: 'Congratulations to the Grade 8 team that took first place at the sub-county science fair with a solar drying project.',
      date: '2026-07-10',
      audience: 'All',
    },
  ];

  return {
    school: {
      name: 'Mwangaza Secondary & Junior School',
      code: 'MWZ-0417',
      county: 'Nairobi',
      motto: 'Light and work',
      logo: 'M',
      term: 'Term 2 · 2026',
    },
    learners,
    assessments,
    invoices,
    teachers,
    staff: [
      { id: 'st1', employeeNo: 'EMP-001', name: 'Miriam Wanjiku', department: 'Languages', position: 'Head of Languages', phone: '0712 000 001', email: 'miriam@school.test', joined: 2019, status: 'active' },
      { id: 'st2', employeeNo: 'EMP-002', name: 'Tom Odhiambo', department: 'Mathematics', position: 'Maths Teacher', phone: '0712 000 002', email: 'tom@school.test', joined: 2020, status: 'active' },
      { id: 'st3', employeeNo: 'EMP-003', name: 'Sofia Ali', department: 'Sciences', position: 'Science Teacher', phone: '0712 000 003', email: 'sofia@school.test', joined: 2021, status: 'active' },
    ],
    announcements,
    extraAreas: {},
  };
}
