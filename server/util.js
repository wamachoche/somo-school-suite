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

// A year of joining stays inside a range a real school could use.
export function optionalYear(value, field, { min = 1950, max = new Date().getFullYear() + 1 } = {}) {
  const year = optionalInt(value, field);
  if (year === null) return null;
  if (year < min || year > max) {
    throw new AppError(400, 'bad_request', `The ${field} must be between ${min} and ${max}.`);
  }
  return year;
}

// A phone may hold digits, spaces, a plus and dashes. Nothing else.
export function optionalPhone(value, field = 'phone') {
  const phone = text(value, 20);
  if (!phone) return '';
  if (!/^[0-9+\s-]{7,20}$/.test(phone)) {
    throw new AppError(400, 'bad_request', `Enter the ${field} as digits, for example 0712 345 678.`);
  }
  return phone;
}

// A date in YYYY-MM-DD form, not in the future and not before 2000.
export function optionalDate(value, field = 'date') {
  if (value === null || value === undefined || value === '') return null;
  const raw = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new AppError(400, 'bad_request', `Enter the ${field} as YYYY-MM-DD.`);
  }
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    throw new AppError(400, 'bad_request', `Enter a real ${field}.`);
  }
  const tomorrow = Date.now() + 24 * 3600 * 1000;
  if (date.getTime() > tomorrow) {
    throw new AppError(400, 'bad_request', `The ${field} cannot be in the future.`);
  }
  if (date.getUTCFullYear() < 2000) {
    throw new AppError(400, 'bad_request', `The ${field} is too far in the past.`);
  }
  return raw;
}

// Whole shillings, within a sane limit for a school invoice.
export function wholeKsh(value, field = 'amount', max = 10_000_000) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new AppError(400, 'bad_request', `The ${field} must be whole Ksh.`);
  }
  if (n > max) {
    throw new AppError(400, 'bad_request', `The ${field} is too large.`);
  }
  return n;
}
