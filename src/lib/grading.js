// Grade scales. Each scale lists grades from best to worst with the lowest
// mark that earns the grade; anything below the last minimum gets `floor`.
// A school may change the minimums, never the grade names.

export const DEFAULT_SCALES = {
  CBE: { grades: ['EE', 'ME', 'AE'], mins: [80, 65, 50], floor: 'BE' },
  '8-4-4': {
    grades: ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-'],
    mins: [80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30],
    floor: 'E',
  },
};

export const CURRICULA = Object.keys(DEFAULT_SCALES);

// A school's choice is a plain object { EE: 80, ME: 65, AE: 50 }.
export function defaultMins(curriculum) {
  const s = DEFAULT_SCALES[curriculum];
  return Object.fromEntries(s.grades.map((g, i) => [g, s.mins[i]]));
}

// Returns the cleaned { grade: min } object, or throws an Error with a plain message.
export function cleanScale(curriculum, raw) {
  const base = DEFAULT_SCALES[curriculum];
  if (!base) throw new Error('Choose CBE or 8-4-4.');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Send the minimum mark for each grade.');
  const keys = Object.keys(raw);
  if (keys.length !== base.grades.length || !base.grades.every((g) => keys.includes(g))) {
    throw new Error(`Give a minimum for exactly these grades: ${base.grades.join(', ')}.`);
  }
  const out = {};
  let previous = 101;
  for (const grade of base.grades) {
    const value = raw[grade];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100) {
      throw new Error(`The minimum for ${grade} must be a whole number from 1 to 100.`);
    }
    if (value >= previous) throw new Error('Each grade needs a lower minimum than the one above it.');
    out[grade] = value;
    previous = value;
  }
  return out;
}

// The grade for a mark under a { grade: min } choice (defaults when empty).
export function gradeFromMins(curriculum, mins, pct) {
  const base = DEFAULT_SCALES[curriculum] || DEFAULT_SCALES['8-4-4'];
  const n = Number(pct);
  for (const grade of base.grades) {
    const min = mins && Number.isInteger(mins[grade]) ? mins[grade] : defaultMins(curriculum)[grade];
    if (n >= min) return grade;
  }
  return base.floor;
}
