// Year-end promotion helpers. Pure functions, so they can be tested without a database.
import { bad } from './errors.js';
import { isUuid } from './rows.js';

// "Grade 7" goes to "Grade 8", "Form 1" to "Form 2". If no class has the next
// name, the learners are suggested to leave (null).
export function suggestTarget(name, classes) {
  const m = /^(.*?)(\d+)(\D*)$/.exec(String(name || '').trim());
  if (!m) return null;
  const next = `${m[1]}${Number(m[2]) + 1}${m[3]}`.toLowerCase();
  const hit = classes.find((c) => String(c.name).trim().toLowerCase() === next);
  return hit ? hit.id : null;
}

// Check a list of moves from the client.
// Each move is { fromClassId, toClassId } and toClassId null means the learners leave.
export function cleanMoves(raw, classIds) {
  if (!Array.isArray(raw) || !raw.length) bad('Choose at least one class to promote.');
  if (raw.length > 60) bad('Promote at most 60 classes at once.');
  const seen = new Set();
  return raw.map((m) => {
    const from = String(m?.fromClassId || '');
    const to = m?.toClassId == null || m.toClassId === '' ? null : String(m.toClassId);
    if (!isUuid(from) || !classIds.has(from)) bad('One of the classes is not in your school.');
    if (to !== null && (!isUuid(to) || !classIds.has(to))) bad('One of the target classes is not in your school.');
    if (to === from) bad('A class cannot be promoted into itself.');
    if (seen.has(from)) bad('A class can be listed only once.');
    seen.add(from);
    return { fromClassId: from, toClassId: to };
  });
}
