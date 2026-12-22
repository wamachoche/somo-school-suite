// The school day: periods, breaks and the class timetable builder.
// Shared by the timetable page and the live clock on the dashboard.

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
export const PERIODS = [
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
export const BREAKS = { 3: 'Break', 7: 'Lunch' };

export const isBreak = (i) => Object.prototype.hasOwnProperty.call(BREAKS, i);

export const PERIOD_NUMBERS = PERIODS.map((_, i) => {
  if (isBreak(i)) return null;
  return i + 1 - Object.keys(BREAKS).filter((k) => Number(k) < i).length;
});

// "8:40" -> 520 minutes after midnight.
const clockToMinutes = (text) => {
  const [h, m] = String(text).trim().split(':').map(Number);
  return h * 60 + m;
};

// Turn "8:00 – 8:40" into start and end minutes. Afternoon times are written
// as 2:00, so any time that is not after the one before it is pushed past noon.
export const SLOTS = (() => {
  let previousEnd = 0;
  return PERIODS.map((span, index) => {
    const [from, to] = span.split('–').map((t) => t.trim());
    let start = clockToMinutes(from);
    if (start < previousEnd) start += 12 * 60;
    let end = clockToMinutes(to);
    if (end <= start) end += 12 * 60;
    previousEnd = end;
    return {
      index,
      start,
      end,
      span,
      breakLabel: isBreak(index) ? BREAKS[index] : null,
      number: PERIOD_NUMBERS[index],
    };
  });
})();

export function buildTimetable(subjects, seed) {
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

// The same timetable the timetable page shows before the user changes it.
export const defaultSeedFor = (clsId) => 7 + String(clsId || '').charCodeAt(0) * 13;

// Where the school day is right now. All times are minutes after midnight.
// Returns the current period or the next one, plus how long until it starts.
export function dayPosition(minutes, weekday) {
  const day = DAYS[weekday - 1];
  if (!day) return { kind: 'weekend', day: null };

  const current = SLOTS.find((s) => minutes >= s.start && minutes < s.end);
  if (current) return { kind: 'now', day, slot: current };

  const next = SLOTS.find((s) => s.start > minutes);
  if (next) {
    const first = SLOTS[0];
    if (minutes < first.start) return { kind: 'before', day, slot: first, wait: first.start - minutes };
    return { kind: 'next', day, slot: next, wait: next.start - minutes };
  }
  return { kind: 'after', day, slot: null };
}
