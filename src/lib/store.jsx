import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { seedData, subjectsFor, classById, gradeOf, TERMS } from './seed.js';

const DATA_KEY = 'somo.data.v2';
const SESSION_KEY = 'somo.session.v3';
// A demo sign-in ends after this long, or when the tab closes.
const SESSION_HOURS = 8;

const StoreCtx = createContext(null);

function loadData() {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.learners) return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.user || !parsed?.expiresAt) return null;
    if (Date.now() > parsed.expiresAt) {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    const allowed = ['admin', 'teacher', 'student', 'parent'];
    if (!allowed.includes(parsed.user.role)) return null;
    return parsed.user;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }) {
  const [data, setData] = useState(() => loadData() || seedData());
  const [session, setSession] = useState(() => loadSession());

  useEffect(() => {
    try {
      localStorage.setItem(DATA_KEY, JSON.stringify(data));
    } catch {
      /* storage full — app still works in memory */
    }
  }, [data]);

  useEffect(() => {
    try {
      if (session) {
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ user: session, expiresAt: Date.now() + SESSION_HOURS * 3600 * 1000 })
        );
      } else {
        sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      /* ignore */
    }
  }, [session]);

  const patch = useCallback((fn) => setData((d) => fn(d)), []);

  const api = useMemo(() => {
    const learnersFor = (role, learnerId) => {
      if (role === 'student' || role === 'parent') {
        return data.learners.filter((l) => l.id === learnerId);
      }
      return data.learners;
    };

    return {
      data,
      session,
      learnersFor,
      // session
      signIn: (s) => setSession(s),
      signOut: () => setSession(null),
      updateSchool: (school) =>
        patch((d) => ({ ...d, school: { ...d.school, ...school } })),
      // learners
      addLearner: (learner) =>
        patch((d) => {
          const year = 26;
          const n = d.learners.length + 1;
          const newLearner = {
            id: `l-${Date.now()}`,
            adm: `SOM/${year}/${String(n).padStart(3, '0')}`,
            active: true,
            joined: 2026,
            ...learner,
          };
          const marks = {};
          subjectsFor(newLearner.cls).forEach((s) => {
            marks[`${newLearner.id}|${s}`] = { 'Term 1': null, 'Term 2': null, 'Term 3': null };
          });
          return {
            ...d,
            learners: [...d.learners, newLearner],
            assessments: { ...d.assessments, ...marks },
          };
        }),
      updateLearner: (id, changes) =>
        patch((d) => ({
          ...d,
          learners: d.learners.map((l) => (l.id === id ? { ...l, ...changes } : l)),
        })),
      deleteLearner: (id) =>
        patch((d) => ({
          ...d,
          learners: d.learners.filter((l) => l.id !== id),
          invoices: d.invoices.filter((i) => i.learnerId !== id),
        })),
      // marks
      setMark: (learnerId, subject, term, value) =>
        patch((d) => {
          const key = `${learnerId}|${subject}`;
          const student = d.learners.find((l) => l.id === learnerId);
          const current = d.assessments[key] || { [term]: null };
          const cleaned = value === '' || value === null ? null : Math.max(0, Math.min(100, Number(value)));
          const next = { ...current, [term]: cleaned };
          const updated = { ...d.assessments, [key]: next };
          // A new mark needs a fee invoice if the learner has none yet.
          let invoices = d.invoices;
          if (student && !invoices.some((i) => i.learnerId === learnerId)) {
            invoices = [
              ...invoices,
              {
                id: `inv-${learnerId}`,
                learnerId,
                term: d.school.term,
                items: [{ desc: 'Tuition', amount: 18000 }],
                total: 18000,
                payments: [],
              },
            ];
          }
          return { ...d, assessments: updated, invoices };
        }),
      // fees
      addInvoice: (learnerId, items, term) =>
        patch((d) => {
          const total = items.reduce((s, i) => s + Number(i.amount || 0), 0);
          return {
            ...d,
            invoices: [
              ...d.invoices,
              {
                id: `inv-${Date.now()}`,
                learnerId,
                term: term || d.school.term,
                items,
                total,
                payments: [],
              },
            ],
          };
        }),
      addPayment: (invoiceId, amount, method, ref) =>
        patch((d) => ({
          ...d,
          invoices: d.invoices.map((inv) =>
            inv.id === invoiceId
              ? {
                  ...inv,
                  payments: [
                    ...inv.payments,
                    {
                      id: `p-${Date.now()}`,
                      amount: Math.max(0, Number(amount) || 0),
                      date: new Date().toISOString().slice(0, 10),
                      method: method || 'M-Pesa',
                      ref: ref || 'MANUAL',
                    },
                  ],
                }
              : inv
          ),
        })),
      // learning areas (extra, on top of the standard list)
      addArea: (clsId, name) =>
        patch((d) => ({
          ...d,
          extraAreas: {
            ...d.extraAreas,
            [clsId]: [...(d.extraAreas?.[clsId] || []), name],
          },
        })),
      removeArea: (clsId, name) =>
        patch((d) => ({
          ...d,
          extraAreas: {
            ...d.extraAreas,
            [clsId]: (d.extraAreas?.[clsId] || []).filter((a) => a !== name),
          },
        })),
      // teachers
      addTeacher: (t) =>
        patch((d) => ({
          ...d,
          teachers: [...d.teachers, { id: `t-${Date.now()}`, ...t }],
        })),
      deleteTeacher: (id) =>
        patch((d) => ({ ...d, teachers: d.teachers.filter((t) => t.id !== id) })),
      // announcements
      addAnnouncement: (a) =>
        patch((d) => ({
          ...d,
          announcements: [
            { id: `a-${Date.now()}`, date: new Date().toISOString().slice(0, 10), ...a },
            ...d.announcements,
          ],
        })),
      deleteAnnouncement: (id) =>
        patch((d) => ({
          ...d,
          announcements: d.announcements.filter((a) => a.id !== id),
        })),
      resetDemo: () => setData(seedData()),
    };
  }, [data, session, patch]);

  return <StoreCtx.Provider value={api}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

// ---------- derived helpers ----------

export function allSubjects(data, clsId) {
  return [...subjectsFor(clsId), ...(data.extraAreas?.[clsId] || [])];
}

export function marksFor(data, learner, term) {
  const cls = classById(learner.cls);
  return allSubjects(data, learner.cls).map((subject) => {
    const key = `${learner.id}|${subject}`;
    const all = data.assessments[key] || {};
    const pct = all[term];
    return {
      subject,
      pct: pct === undefined ? null : pct,
      grade: gradeOf(cls.curriculum, pct),
    };
  });
}

export function meanOf(data, learner, term) {
  const rows = marksFor(data, learner, term).filter((r) => r.pct !== null);
  if (!rows.length) return null;
  return Math.round(rows.reduce((s, r) => s + Number(r.pct), 0) / rows.length);
}

export function subjectMean(data, clsId, subject, term) {
  const rows = data.learners.filter((l) => l.cls === clsId);
  const vals = rows
    .map((l) => data.assessments[`${l.id}|${subject}`]?.[term])
    .filter((v) => v !== null && v !== undefined);
  if (!vals.length) return null;
  return Math.round(vals.reduce((s, v) => s + Number(v), 0) / vals.length);
}

export function invoiceFor(data, learnerId) {
  return data.invoices.find((i) => i.learnerId === learnerId) || null;
}

export function paidOf(invoice) {
  if (!invoice) return 0;
  return invoice.payments.reduce((s, p) => s + Number(p.amount), 0);
}

export function balanceOf(invoice) {
  if (!invoice) return 0;
  return Math.max(0, invoice.total - paidOf(invoice));
}

export function collectionRate(data) {
  const total = data.invoices.reduce((s, i) => s + i.total, 0);
  const paid = data.invoices.reduce((s, i) => s + paidOf(i), 0);
  if (!total) return 0;
  return Math.round((paid / total) * 100);
}

export { TERMS };
