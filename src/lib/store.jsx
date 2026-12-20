import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { seedData, subjectsFor, classById, gradeOf, TERMS, CLASSES } from './seed.js';
import { nextAdmissionNumber, validateMark, validatePayment } from './rules.js';
import { apiRequest, setCsrfToken } from './api.js';

const StoreCtx = createContext(null);

// Map a server class name to the client class id used by the pages.
function clientClassIdByName() {
  return Object.fromEntries(CLASSES.map((c) => [c.name, c.id]));
}

export function StoreProvider({ children }) {
  const [data, setData] = useState(() => seedData());
  const [session, setSession] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const mapsRef = useRef({});

  // Restore the session from the cookie on first load.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await apiRequest('/api/auth/me');
        if (cancelled) return;
        setSession(me.user);
        setCsrfToken(me.csrf);
      } catch {
        // Not signed in. Keep demo data.
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadAll = useCallback(async (user) => {
    if (!user) return;
    try {
      const boot = await apiRequest('/api/bootstrap');
      const nameToClient = clientClassIdByName();
      const serverClassToClient = {};
      const clientToServerClass = {};
      for (const c of boot.classes) {
        const cid = nameToClient[c.name] || c.id;
        serverClassToClient[c.id] = cid;
        clientToServerClass[cid] = c.id;
      }
      const subjectMap = {};
      const extraAreas = {};
      for (const c of boot.classes) {
        const cid = serverClassToClient[c.id];
        subjectMap[cid] = {};
        const extras = [];
        for (const s of c.subjects || []) {
          subjectMap[cid][s.name] = s.id;
          if (s.isExtra) extras.push(s.name);
        }
        extraAreas[cid] = extras;
      }
      const termMap = {};
      for (const t of boot.terms || []) termMap[t.label] = t.id;
      const current = boot.currentTerm;
      const termString = current ? `${current.label} · ${current.year}` : 'Term 2 · 2026';

      // learners (all pages). Student/parent accounts see only their linked
      // learners, which /api/bootstrap already returns as myLearners.
      let learners = [];
      if (user.role === 'student' || user.role === 'parent') {
        learners = boot.myLearners || [];
      } else {
        let page = 1;
        while (true) {
          const res = await apiRequest(`/api/learners?page=${page}&size=50`);
          const batch = res.learners || [];
          learners.push(...batch);
          if (page >= (res.pages || 1) || !batch.length) break;
          page += 1;
        }
      }
      const clientLearners = learners.map((l) => ({
        id: l.id,
        adm: l.adm,
        name: l.name,
        cls: serverClassToClient[l.classId] || l.classId,
        gender: l.gender,
        guardian: l.guardian,
        phone: l.phone,
        joined: l.joined,
        active: l.active,
      }));

      // announcements
      const annRes = await apiRequest('/api/announcements');
      const announcements = (annRes.announcements || []).map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        date: String(a.date || '').slice(0, 10),
        audience: a.audience,
      }));

      // invoices per learner
      const invoices = [];
      for (const l of clientLearners) {
        try {
          const res = await apiRequest(`/api/invoices?learnerId=${l.id}`);
          for (const inv of res.invoices || []) {
            invoices.push({
              id: inv.id,
              learnerId: inv.learnerId,
              term: inv.termLabel || termString,
              items: (inv.items || []).map((i) => ({ id: i.id, desc: i.description, amount: i.amount })),
              total: inv.total,
              payments: (inv.payments || []).map((p) => ({
                id: p.id,
                amount: p.amount,
                date: String(p.paidOn || '').slice(0, 10),
                method: p.method,
                ref: p.reference,
              })),
            });
          }
        } catch {
          /* skip */
        }
      }

      // assessments (bulk)
      const assRes = await apiRequest('/api/assessments');
      const assessments = {};
      for (const a of assRes.assessments || []) {
        const key = `${a.learnerId}|${a.subject}`;
        if (!assessments[key]) assessments[key] = { 'Term 1': null, 'Term 2': null, 'Term 3': null };
        assessments[key][a.term] = a.pct;
      }

      mapsRef.current = { serverClassToClient, clientToServerClass, subjectMap, termMap, termString };

      setData({
        school: {
          name: boot.school.name,
          code: boot.school.code,
          county: boot.school.county,
          motto: 'Light and work',
          logo: (boot.school.name || 'S').slice(0, 1),
          term: termString,
        },
        learners: clientLearners,
        assessments,
        invoices,
        teachers: seedData().teachers,
        announcements,
        extraAreas,
      });
    } catch (e) {
      // Leave current data in place on failure.
    }
  }, []);

  useEffect(() => {
    if (session) loadAll(session);
  }, [session, loadAll]);

  const patch = useCallback((fn) => setData((d) => fn(d)), []);

  const api = useMemo(() => {
    const learnersFor = (role, learnerId) => {
      if (role === 'student' || role === 'parent') {
        return data.learners.filter((l) => l.id === learnerId);
      }
      return data.learners;
    };

    const maps = () => mapsRef.current || {};

    return {
      data,
      session,
      authChecked,
      loading: false,
      learnersFor,
      // session
      signIn: (s) => setSession(s),
      signOut: async () => {
        try {
          await apiRequest('/api/auth/logout', { method: 'POST' });
        } catch {
          /* ignore */
        }
        setSession(null);
        setCsrfToken('');
        setData(seedData());
      },
      updateSchool: async (school) => {
        patch((d) => ({ ...d, school: { ...d.school, ...school } }));
      },
      // learners
      addLearner: async (learner) => {
        const m = maps();
        const serverClassId = m.clientToServerClass?.[learner.cls];
        try {
          await apiRequest('/api/learners', {
            method: 'POST',
            body: {
              name: learner.name,
              gender: learner.gender || 'F',
              guardian: learner.guardian || '',
              phone: learner.phone || '',
              joined: learner.joined,
              classId: serverClassId,
            },
          });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not add learner.';
        }
      },
      updateLearner: async (id, changes) => {
        const m = maps();
        const body = {};
        if (changes.name !== undefined) body.name = changes.name;
        if (changes.cls !== undefined) body.classId = m.clientToServerClass?.[changes.cls];
        if (changes.gender !== undefined) body.gender = changes.gender;
        if (changes.guardian !== undefined) body.guardian = changes.guardian;
        if (changes.phone !== undefined) body.phone = changes.phone;
        if (changes.active !== undefined) body.active = changes.active;
        try {
          await apiRequest(`/api/learners/${id}`, { method: 'PATCH', body });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not update learner.';
        }
      },
      deleteLearner: async (id) => {
        try {
          await apiRequest(`/api/learners/${id}`, { method: 'DELETE' });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not delete learner.';
        }
      },
      // marks
      setMark: (learnerId, subject, term, value) => {
        const check = validateMark(value);
        if (!check.ok) return check.error;
        const key = `${learnerId}|${subject}`;
        patch((d) => {
          const current = d.assessments[key] || {};
          return { ...d, assessments: { ...d.assessments, [key]: { ...current, [term]: check.value } } };
        });
        const m = maps();
        const learner = data.learners.find((l) => l.id === learnerId);
        const cls = learner?.cls;
        const subjectId = m.subjectMap?.[cls]?.[subject];
        const termId = m.termMap?.[term];
        (async () => {
          try {
            await apiRequest('/api/marks', {
              method: 'PUT',
              body: { learnerId, subjectId, termId, pct: check.value },
            });
          } catch {
            /* ignore */
          }
        })();
        return null;
      },
      // fees
      addInvoice: async (learnerId, items, term) => {
        const m = maps();
        const termId = term ? m.termMap?.[term.replace(/ · .*/, '')] || m.termMap?.[term] : null;
        // resolve term id from label
        const label = term ? String(term).split(' · ')[0].trim() : null;
        const tid = label ? m.termMap?.[label] : null;
        try {
          await apiRequest('/api/invoices', {
            method: 'POST',
            body: { learnerId, termId: tid, items: items.map((i) => ({ description: i.desc || i.description, amount: i.amount })) },
          });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not create invoice.';
        }
      },
      addPayment: async (invoiceId, amount, method, ref) => {
        const invoice = data.invoices.find((i) => i.id === invoiceId);
        if (!invoice) return 'That invoice is not in the records any more.';
        const paid = invoice.payments.reduce((s, p) => s + Number(p.amount || 0), 0);
        const balance = Math.max(0, invoice.total - paid);
        const refs = data.invoices.flatMap((i) => i.payments.map((p) => p.ref));
        const error = validatePayment({ amount, balance, ref, existingRefs: refs });
        if (error) return error;
        try {
          await apiRequest(`/api/invoices/${invoiceId}/payments`, {
            method: 'POST',
            body: { amount: Number(amount), method: method || 'M-Pesa', reference: String(ref || 'MANUAL').trim() },
          });
          if (session) await loadAll(session);
        } catch (e) {
          return e.message || 'Payment failed.';
        }
        return null;
      },
      // learning areas
      addArea: async (clsId, name) => {
        const m = maps();
        const serverClassId = m.clientToServerClass?.[clsId];
        try {
          await apiRequest('/api/subjects', {
            method: 'POST',
            body: { classId: serverClassId, name, isExtra: true },
          });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not add learning area.';
        }
      },
      removeArea: async (clsId, name) => {
        const m = maps();
        const subjectId = m.subjectMap?.[clsId]?.[name];
        if (!subjectId) return 'Learning area not found.';
        try {
          await apiRequest(`/api/subjects/${subjectId}`, { method: 'DELETE' });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not remove learning area.';
        }
      },
      // teachers (no backend yet; keep local only)
      addTeacher: (t) =>
        patch((d) => ({
          ...d,
          teachers: [...d.teachers, { id: `t-${Date.now()}`, ...t }],
        })),
      deleteTeacher: (id) =>
        patch((d) => ({ ...d, teachers: d.teachers.filter((t) => t.id !== id) })),
      // announcements
      addAnnouncement: async (a) => {
        try {
          await apiRequest('/api/announcements', {
            method: 'POST',
            body: { title: a.title, body: a.body, audience: a.audience || 'All' },
          });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not post announcement.';
        }
      },
      deleteAnnouncement: async (id) => {
        try {
          await apiRequest(`/api/announcements/${id}`, { method: 'DELETE' });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not remove announcement.';
        }
      },
      resetDemo: () => setData(seedData()),
    };
  }, [data, session, patch, loadAll]);

  return <StoreCtx.Provider value={api}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

// ---------- derived helpers (unchanged) ----------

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
