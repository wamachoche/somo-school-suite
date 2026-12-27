// Finds teachers who are placed in two classes at the same time.
// timetables: { classKey: grid }  assignments: [{ userId, name, classKey, subject }]
// A teacher assigned to a whole class ('*') counts for a lesson only when no
// teacher is assigned to that exact subject in the class.
import { DAYS, PERIODS, isBreak } from '../src/lib/schedule.js';

export function findClashes(timetables, assignments) {
  const specific = new Set(
    assignments.filter((a) => a.subject !== '*').map((a) => `${a.classKey}|${a.subject}`)
  );
  const clashes = [];
  for (const day of DAYS) {
    for (let p = 0; p < PERIODS.length; p++) {
      if (isBreak(p)) continue;
      const seen = new Map(); // userId -> { name, classes:Set }
      for (const [classKey, grid] of Object.entries(timetables)) {
        const subject = grid?.[day]?.[p]?.subject;
        if (!subject) continue;
        const hasSpecific = specific.has(`${classKey}|${subject}`);
        for (const a of assignments) {
          if (a.classKey !== classKey) continue;
          const covers = a.subject === subject || (a.subject === '*' && !hasSpecific);
          if (!covers) continue;
          if (!seen.has(a.userId)) seen.set(a.userId, { name: a.name, classes: new Set() });
          seen.get(a.userId).classes.add(classKey);
        }
      }
      for (const [userId, v] of seen) {
        if (v.classes.size > 1) {
          clashes.push({ day, period: p, time: PERIODS[p], userId, teacher: v.name, classes: [...v.classes].sort() });
        }
      }
    }
  }
  return clashes;
}
