// Row shapes for the API. The database uses snake_case; server/access.js and
// the browser use camelCase. Convert once, here.
export const learnerDto = (row) => ({
  id: row.id,
  schoolId: row.school_id,
  adm: row.adm,
  name: row.name,
  classId: row.class_id,
  className: row.class_name ?? undefined,
  gender: row.gender,
  guardian: row.guardian_name,
  phone: row.guardian_phone,
  joined: row.joined,
  active: row.active,
  deletedAt: row.deleted_at,
});

export const invoiceDto = (row, { items = [], payments = [] } = {}) => {
  const paid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  return {
    id: row.id,
    schoolId: row.school_id,
    learnerId: row.learner_id,
    termId: row.term_id,
    termLabel: row.term_label ?? undefined,
    total: row.total,
    paid,
    balance: Math.max(0, row.total - paid),
    items,
    payments,
  };
};

export const paymentDto = (row) => ({
  id: row.id,
  invoiceId: row.invoice_id,
  amount: row.amount,
  method: row.method,
  reference: row.reference,
  paidOn: row.paid_on,
});

export const announcementDto = (row) => ({
  id: row.id,
  schoolId: row.school_id,
  title: row.title,
  body: row.body,
  audience: row.audience,
  date: row.posted_at,
});
