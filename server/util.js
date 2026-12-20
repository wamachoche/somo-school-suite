// Small shared helpers for the routes.
import { AppError } from './errors.js';

// Page numbers that stay inside the real range, for a total row count.
export function pageWindow(total, page, size, maxSize = 50) {
  const safeSize = Math.min(maxSize, Math.max(1, Number(size) || 10));
  const pages = Math.max(1, Math.ceil(total / safeSize));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  return { size: safeSize, pages, page: current, offset: (current - 1) * safeSize };
}

// The term is set by the month: January to April is Term 1, and so on.
export function currentTermIndex(date = new Date()) {
  const month = date.getMonth();
  if (month <= 3) return 0;
  if (month <= 7) return 1;
  return 2;
}

export function termIndex(label) {
  const match = /Term\s*([123])/i.exec(String(label || ''));
  return match ? { index: Number(match[1]), label: `Term ${match[1]}` } : null;
}

export function text(value, maxLength = 120) {
  if (value === null || value === undefined) return '';
  return String(value).trim().slice(0, maxLength);
}

export function requiredText(value, field, maxLength = 120) {
  const clean = text(value, maxLength);
  if (!clean) throw new AppError(400, 'bad_request', `Enter the ${field}.`);
  return clean;
}

export function optionalInt(value, field) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n)) {
    throw new AppError(400, 'bad_request', `The ${field} must be a whole number.`);
  }
  return n;
}
