import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { seedData, subjectsFor, classById, gradeOf, TERMS, CLASSES, setGradeScales } from './seed.js';
import { nextAdmissionNumber, validateMark, validatePayment } from './rules.js';
import { apiRequest, isDemoMode, setCsrfToken, setDemoMode } from './api.js';

const StoreCtx = createContext(null);

// Map a server class name to the client class id used by the pages.
function clientClassIdByName() {
  return Object.fromEntries(CLASSES.map((c) => [c.name, c.id]));
}

// A real session must never show the sample school, so the shell waits for
// /api/bootstrap. This blank state is used if the load fails.
function emptyData() {
  return {
    school: { name: '', code: '', county: '', motto: '', logo: 'S', term: '' },
    learners: [],
    assessments: {},
    invoices: [],
    teachers: [],
    staff: [],
    users: [],
    announcements: [],
    extraAreas: {},
  };
}

export function StoreProvider({ children }) {
  const [data, setData] = useState(() => seedData());
  const [session, setSession] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [schoolReady, setSchoolReady] = useState(false);
  const [grantedAreas, setGrantedAreas] = useState([]);
  const mapsRef = useRef({});

  // Restore the session from the cookie on first load. Skip the request
  // when this browser has no session hint, so a first visit logs no 401.
  useEffect(() => {
    let cancelled = false;
    let hint = false;
    try {
      hint = window.localStorage.getItem('somo_session') === '1';
    } catch {
      hint = false;
    }
    if (!hint) {
      setAuthChecked(true);
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const me = await apiRequest('/api/auth/me');
        if (cancelled) return;
        setSession(me.user);
        setCsrfToken(me.csrf);
        if (!me.user.demo) setSchoolReady(false);
      } catch {
        // The hint was stale. Clear it and keep the demo data.
        try {
          window.localStorage.removeItem('somo_session');
        } catch {
          /* ignore */
        }
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadAll = useCallback(async (user) => {
    if (!user || user.demo) return;
    try {
      const boot = await apiRequest('/api/bootstrap');
      setGrantedAreas(Array.isArray(boot.user?.extraAreas) ? boot.user.extraAreas : []);
      // The school's own grade boundaries, if it set any. Built-in ones apply on failure.
      try {
        setGradeScales((await apiRequest('/api/grading')).scales);
      } catch {
        setGradeScales({});
      }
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

      // staff
      let staff = [];
      try {
        const staffRes = await apiRequest('/api/staff?page=1&size=200');
        staff = (staffRes.staff || []).map((s) => ({
          id: s.id,
          employeeNo: s.employeeNo,
          name: s.name,
          department: s.department,
          position: s.position,
          phone: s.phone,
          email: s.email,
          joined: s.joined,
          status: s.status,
        }));
      } catch {
        /* skip */
      }

      // users (admin only; ignore 403 for other roles)
      let users = [];
      try {
        const usersRes = await apiRequest('/api/users');
        users = (usersRes.users || []).map((u) => ({
          id: u.id,
          email: u.email,
          name: u.name,
          role: u.role,
          status: u.status,
          learnerId: u.learnerId,
          learnerName: u.learnerName,
          createdAt: u.createdAt,
        }));
      } catch {
        /* skip */
      }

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

      setSchoolReady(true);
      setData({
        school: {
          name: boot.school.name,
          code: boot.school.code,
          county: boot.school.county,
          admPrefix: boot.school.admPrefix || 'SOM',
          motto: 'Light and work',
          logo: (boot.school.name || 'S').slice(0, 1),
          term: termString,
        },
        learners: clientLearners,
        assessments,
        invoices,
        teachers: seedData().teachers,
        staff,
        users,
        announcements,
        extraAreas,
      });
    } catch (e) {
      // Never fall back to the sample school for a real session.
      mapsRef.current = {};
      setData(emptyData());
      setSchoolReady(true);
    }
  }, []);

  useEffect(() => {
    if (session && !session.demo) loadAll(session);
  }, [session, loadAll]);

  // A real session must never inherit the demo network block.
  useEffect(() => {
    if (session && !session.demo && isDemoMode()) setDemoMode(false);
  }, [session]);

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
      schoolReady,
      grantedAreas,
      loading: false,
      learnersFor,
      // session
      signIn: (s) => {
        setDemoMode(Boolean(s?.demo));
        // A real account loads its own school before the shell is shown.
        if (s && !s.demo) setSchoolReady(false);
        setSession(s);
      },
      // Start the demo immediately. No password and no server call: the
      // sample school is already in memory, so every role opens at once.
      startDemo: (role = 'admin', learnerId) => {
        const seed = seedData();
        const pick =
          role === 'student' || role === 'parent'
            ? learnerId || seed.learners[0]?.id || null
            : null;
        setData(seed);
        mapsRef.current = {};
        setCsrfToken('');
        // No network call leaves this browser while the demo is open.
        setDemoMode(true);
        setSchoolReady(true);
        try {
          window.localStorage.removeItem('somo_session');
        } catch {
          /* ignore */
        }
        setSession({
          id: 'demo',
          email: 'demo@somo.school',
          name: 'Demo workspace',
          role,
          learnerId: pick,
          demo: true,
        });
        setAuthChecked(true);
      },
      signOut: async () => {
        if (!session?.demo) {
          try {
            await apiRequest('/api/auth/logout', { method: 'POST' });
          } catch {
            /* ignore */
          }
        }
        setSession(null);
        setCsrfToken('');
        setDemoMode(false);
        setSchoolReady(false);
        try {
          window.localStorage.removeItem('somo_session');
        } catch {
          /* ignore */
        }
        setData(seedData());
      },
      updateSchool: async (school) => {
        patch((d) => ({ ...d, school: { ...d.school, ...school } }));
      },
      // learners
      addLearner: async (learner) => {
        if (session?.demo) {
          const adm = nextAdmissionNumber(data.learners, 26);
          const id = `l-demo-${Date.now()}`;
          const total = learner.cls?.startsWith('f') ? 28500 : 22500;
          patch((d) => ({
            ...d,
            learners: [
              ...d.learners,
              {
                id,
                adm,
                name: learner.name,
                cls: learner.cls,
                gender: learner.gender || 'F',
                guardian: learner.guardian || '',
                phone: learner.phone || '',
                joined: learner.joined,
                active: true,
              },
            ],
            invoices: [
              ...d.invoices,
              {
                id: `inv-${id}`,
                learnerId: id,
                term: d.school.term,
                items: [
                  { desc: 'Tuition', amount: total - 4500 },
                  { desc: 'Activity & lunch', amount: 4500 },
                ],
                total,
                payments: [],
              },
            ],
          }));
          return null;
        }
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
      importLearners: async (csv) => {
        if (session?.demo) {
          return { created: 0, errors: [{ error: 'Demo mode does not import.' }] };
        }
        try {
          const res = await apiRequest('/api/learners/bulk', { method: 'POST', body: { csv } });
          if (session) await loadAll(session);
          return res;
        } catch (e) {
          return { created: 0, errors: [{ error: e.message || 'Import failed.' }] };
        }
      },
      updateLearner: async (id, changes) => {
        if (session?.demo) {
          patch((d) => ({
            ...d,
            learners: d.learners.map((l) => (l.id === id ? { ...l, ...changes } : l)),
          }));
          return null;
        }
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
        if (session?.demo) {
          patch((d) => ({
            ...d,
            learners: d.learners.filter((l) => l.id !== id),
            invoices: d.invoices.filter((i) => i.learnerId !== id),
          }));
          return null;
        }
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
        if (!session?.demo) {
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
        }
        return null;
      },
      // fees
      addInvoice: async (learnerId, items, term) => {
        if (session?.demo) {
          const id = `inv-demo-${Date.now()}`;
          const total = items.reduce((s, i) => s + Number(i.amount || 0), 0);
          patch((d) => ({
            ...d,
            invoices: [
              ...d.invoices,
              {
                id,
                learnerId,
                term: term || d.school.term,
                items: items.map((i) => ({
                  id: `it-${Math.random().toString(36).slice(2, 8)}`,
                  desc: i.desc || i.description,
                  amount: i.amount,
                })),
                total,
                payments: [],
              },
            ],
          }));
          return null;
        }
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
        if (session?.demo) {
          patch((d) => ({
            ...d,
            invoices: d.invoices.map((i) =>
              i.id === invoiceId
                ? {
                    ...i,
                    payments: [
                      ...i.payments,
                      {
                        id: `p-demo-${Date.now()}`,
                        amount: Number(amount),
                        date: new Date().toISOString().slice(0, 10),
                        method: method || 'M-Pesa',
                        ref: String(ref || 'MANUAL').trim(),
                      },
                    ],
                  }
                : i
            ),
          }));
          return null;
        }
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
        if (session?.demo) {
          patch((d) => ({
            ...d,
            extraAreas: { ...d.extraAreas, [clsId]: [...(d.extraAreas?.[clsId] || []), name] },
          }));
          return null;
        }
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
        if (session?.demo) {
          patch((d) => ({
            ...d,
            extraAreas: {
              ...d.extraAreas,
              [clsId]: (d.extraAreas?.[clsId] || []).filter((x) => x !== name),
            },
          }));
          return null;
        }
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
      // staff
      addStaff: async (s) => {
        if (session?.demo) {
          patch((d) => ({
            ...d,
            staff: [
              ...d.staff,
              { id: `st-demo-${Date.now()}`, employeeNo: s.employeeNo, name: s.name, department: s.department || '', position: s.position || '', phone: s.phone || '', email: s.email || '', joined: s.joined || null, status: 'active' },
            ],
          }));
          return null;
        }
        try {
          await apiRequest('/api/staff', {
            method: 'POST',
            body: {
              employeeNo: s.employeeNo,
              name: s.name,
              department: s.department,
              position: s.position,
              phone: s.phone,
              email: s.email,
              joined: s.joined,
            },
          });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not add staff.';
        }
      },
      updateStaff: async (id, changes) => {
        if (session?.demo) {
          patch((d) => ({
            ...d,
            staff: d.staff.map((s) => (s.id === id ? { ...s, ...changes } : s)),
          }));
          return null;
        }
        try {
          await apiRequest(`/api/staff/${id}`, { method: 'PATCH', body: changes });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not update staff.';
        }
      },
      deleteStaff: async (id) => {
        if (session?.demo) {
          patch((d) => ({ ...d, staff: d.staff.filter((s) => s.id !== id) }));
          return null;
        }
        try {
          await apiRequest(`/api/staff/${id}`, { method: 'DELETE' });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not remove staff.';
        }
      },
      // users (admin)
      addUser: async (u) => {
        if (session?.demo) {
          patch((d) => ({
            ...d,
            users: [
              ...(d.users || []),
              { id: `u-demo-${Date.now()}`, email: u.email, name: u.name, role: u.role, status: 'active', learnerId: u.learnerId || null },
            ],
          }));
          return null;
        }
        try {
          await apiRequest('/api/users', {
            method: 'POST',
            body: {
              email: u.email,
              password: u.password,
              role: u.role,
              name: u.name,
              learnerId: u.learnerId || undefined,
            },
          });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not create user.';
        }
      },
      updateUser: async (id, changes) => {
        if (session?.demo) {
          patch((d) => ({
            ...d,
            users: (d.users || []).map((u) => (u.id === id ? { ...u, ...changes } : u)),
          }));
          return null;
        }
        try {
          await apiRequest(`/api/users/${id}`, { method: 'PATCH', body: changes });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not update user.';
        }
      },
      inviteUser: async (u) => {
        if (session?.demo) {
          patch((d) => ({
            ...d,
            users: [
              ...(d.users || []),
              { id: `u-demo-${Date.now()}`, email: u.email, name: u.name, role: u.role, status: 'active', learnerId: u.learnerId || null },
            ],
          }));
          return null;
        }
        try {
          await apiRequest('/api/users/invite', {
            method: 'POST',
            body: {
              email: u.email,
              role: u.role,
              name: u.name,
              learnerId: u.learnerId || undefined,
            },
          });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not send the invite.';
        }
      },
      resetUserPassword: async (id) => {
        if (session?.demo) {
          return null;
        }
        try {
          await apiRequest(`/api/users/${id}/reset-password`, { method: 'POST' });
          return null;
        } catch (e) {
          return e.message || 'Could not send the reset link.';
        }
      },
      deleteUser: async (id) => {
        if (session?.demo) {
          patch((d) => ({ ...d, users: (d.users || []).filter((u) => u.id !== id) }));
          return null;
        }
        try {
          await apiRequest(`/api/users/${id}`, { method: 'DELETE' });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not remove user.';
        }
      },
      // announcements
      addAnnouncement: async (a) => {
        if (session?.demo) {
          patch((d) => ({
            ...d,
            announcements: [
              {
                id: `a-demo-${Date.now()}`,
                title: a.title,
                body: a.body,
                date: new Date().toISOString().slice(0, 10),
                audience: a.audience || 'All',
              },
              ...d.announcements,
            ],
          }));
          return null;
        }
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
        if (session?.demo) {
          patch((d) => ({ ...d, announcements: d.announcements.filter((a) => a.id !== id) }));
          return null;
        }
        try {
          await apiRequest(`/api/announcements/${id}`, { method: 'DELETE' });
          if (session) await loadAll(session);
          return null;
        } catch (e) {
          return e.message || 'Could not remove announcement.';
        }
      },
      // Fetch everything again from the server, for example after a bulk change.
      reload: async () => {
        if (session && !session.demo) await loadAll(session);
      },
      resetDemo: () => setData(seedData()),
    };
  }, [data, session, authChecked, schoolReady, patch, loadAll]);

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
