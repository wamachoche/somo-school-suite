import { useMemo, useState } from 'react';
import { useStore, invoiceFor, paidOf, balanceOf, collectionRate } from '../lib/store.jsx';
import { CLASSES, classById, money } from '../lib/seed.js';
import { PageHead, StatCard, Modal, Empty, NoLearner } from './ui.jsx';
import FeeSetup from './FeeSetup.jsx';
import { isDemoMode } from '../lib/api.js';
import { canManage } from '../lib/rules.js';

// Printed statements are HTML. Escape every value that comes from a record.
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

export default function Fees() {
  const { data, session, addPayment } = useStore();
  const role = session?.role || 'admin';
  const personal = role === 'parent' || role === 'student';
  const mine = data.learners.find((l) => l.id === session?.learnerId) || data.learners[0];

  const [q, setQ] = useState('');
  const [cls, setCls] = useState('all');
  const [status, setStatus] = useState('all');
  const [pay, setPay] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'M-Pesa', ref: '' });
  const [statement, setStatement] = useState(null);
  const [payError, setPayError] = useState('');
  const [toast, setToast] = useState('');

  const say = (m) => {
    setToast(m);
    window.setTimeout(() => setToast(''), 2400);
  };

  const invoices = useMemo(() => {
    let rows = data.invoices;
    if (personal) rows = rows.filter((i) => i.learnerId === mine?.id);
    if (cls !== 'all') rows = rows.filter((i) => data.learners.find((l) => l.id === i.learnerId)?.cls === cls);
    if (status !== 'all') {
      rows = rows.filter((i) => {
        const bal = balanceOf(i);
        return status === 'owing' ? bal > 0 : bal === 0;
      });
    }
    const needle = q.trim().toLowerCase();
    if (needle) {
      rows = rows.filter((i) => {
        const l = data.learners.find((x) => x.id === i.learnerId);
        return l && (l.name.toLowerCase().includes(needle) || l.adm.toLowerCase().includes(needle));
      });
    }
    return rows;
  }, [data, q, cls, status, personal, mine]);

  const totalInvoiced = data.invoices.reduce((s, i) => s + i.total, 0);
  const totalPaid = data.invoices.reduce((s, i) => s + paidOf(i), 0);
  const rate = collectionRate(data);

  const openPay = (inv) => {
    setPayError('');
    setPayForm({ amount: String(balanceOf(inv)), method: 'M-Pesa', ref: '' });
    setPay(inv);
  };

  const savePayment = async (e) => {
    e.preventDefault();
    // The store checks the amount, the balance and the receipt number again.
    const error = await addPayment(pay.id, payForm.amount, payForm.method, payForm.ref);
    if (error) {
      setPayError(error);
      return;
    }
    const learner = data.learners.find((l) => l.id === pay.learnerId);
    setPay(null);
    setPayError('');
    say(`${money(payForm.amount)} recorded for ${learner?.name || 'learner'}.`);
  };

  const printStatement = (inv, learner) => {
    const clsName = classById(learner.cls).name;
    const win = window.open('', '_blank', 'width=760,height=900');
    if (!win) return;
    const rows = inv.items
      .map((it) => `<tr><td>${esc(it.desc)}</td><td style="text-align:right">${money(it.amount)}</td></tr>`)
      .join('');
    const pays = inv.payments
      .map((p) => `<tr><td>${esc(p.date)}</td><td>${esc(p.method)}</td><td>${esc(p.ref)}</td><td style="text-align:right">${money(p.amount)}</td></tr>`)
      .join('');
    win.document.write(`<!doctype html><html><head><title>Fee statement · ${esc(learner.name)}</title>
      <style>
        body{font-family:Georgia,serif;color:#17150f;padding:36px;max-width:680px;margin:auto}
        h1{font-size:22px;margin:0 0 2px} .sub{font-family:monospace;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6d6655}
        h2{font-size:16px;margin-top:26px;border-bottom:2px solid #17150f;padding-bottom:4px}
        table{width:100%;border-collapse:collapse;margin-top:8px;font-size:13px}
        td,th{padding:6px 4px;border-bottom:1px solid #ccc;text-align:left} th{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#6d6655}
        .total{font-weight:700;font-size:15px} .bal{background:#f3eee2;padding:12px;margin-top:16px;border:2px solid #17150f;font-size:15px}
        .meta{display:flex;gap:32px;margin-top:14px;font-size:13px} .meta span{display:block;font-family:monospace;font-size:10px;color:#6d6655;text-transform:uppercase}
      </style></head><body>
      <h1>${esc(data.school.name)}</h1>
      <div class="sub">${esc(data.school.county)} · ${esc(data.school.code)} · fee statement</div>
      <div class="meta">
        <div><span>Learner</span>${esc(learner.name)}</div>
        <div><span>Admission</span>${esc(learner.adm)}</div>
        <div><span>Class</span>${esc(clsName)}</div>
        <div><span>Term</span>${esc(inv.term)}</div>
      </div>
      <h2>Invoiced items</h2>
      <table><thead><tr><th>Item</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rows}
      <tr><td class="total">Total invoiced</td><td class="total" style="text-align:right">${money(inv.total)}</td></tr></tbody></table>
      <h2>Payments received</h2>
      <table><thead><tr><th>Date</th><th>Method</th><th>Receipt</th><th style="text-align:right">Amount</th></tr></thead><tbody>
      ${pays || '<tr><td colspan="4">No payments recorded</td></tr>'}
      <tr><td class="total" colspan="3">Total paid</td><td class="total" style="text-align:right">${money(paidOf(inv))}</td></tr></tbody></table>
      <div class="bal">Balance due: <b>${money(balanceOf(inv))}</b></div>
      <p style="font-size:11px;color:#6d6655;margin-top:24px">Generated by Somo on ${new Date().toLocaleDateString('en-KE')}. Pay by M-Pesa paybill 445500, account = admission number.</p>
      </body></html>`);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 350);
  };

  if (personal && !mine) return <NoLearner />;

  if (personal) {
    const inv = invoiceFor(data, mine.id);
    return (
      <div className="page">
        <PageHead
          eyebrow={`${classById(mine.cls).name} · ${mine.adm}`}
          title="Fees"
          sub="The invoice for this term, every payment and the balance still due."
          actions={
            inv && (
              <button className="btn btn-ink btn-sm" onClick={() => printStatement(inv, mine)}>
                Download statement
              </button>
            )
          }
        />
        {inv ? (
          <Statement invoice={inv} learner={mine} onPrint={() => printStatement(inv, mine)} />
        ) : (
          <div className="panel"><Empty>No invoice has been raised for this learner.</Empty></div>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <PageHead
        eyebrow="Money in, money out"
        title="Fees"
        sub="Invoices, payments and balances for every learner. Record a payment in two clicks."
      />

      <div className="kpi-grid">
        <StatCard label="Invoiced this term" value={money(totalInvoiced)} delta={`${data.invoices.length} invoices`} icon="05" />
        <StatCard label="Collected" value={money(totalPaid)} delta={`${rate}% of invoiced`} icon="✓" />
        <StatCard label="Outstanding" value={money(totalInvoiced - totalPaid)} delta="Follow up before closing day" down icon="!" />
        <StatCard label="Learners owing" value={data.invoices.filter((i) => balanceOf(i) > 0).length} delta={`of ${data.learners.length} learners`} icon="02" />
      </div>

      <div className="panel">
        <div className="panel-head">
          <div className="toolbar">
            <input className="input search" placeholder="Search learner or admission no." value={q} onChange={(e) => setQ(e.target.value)} />
            <select value={cls} onChange={(e) => setCls(e.target.value)}>
              <option value="all">All classes</option>
              {CLASSES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All balances</option>
              <option value="owing">Owing</option>
              <option value="cleared">Cleared</option>
            </select>
          </div>
          <span className="label plain">{invoices.length} invoices</span>
        </div>
        <div className="table-wrap">
          {invoices.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Class</th>
                  <th>Invoiced</th>
                  <th>Paid</th>
                  <th>Balance</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const l = data.learners.find((x) => x.id === inv.learnerId);
                  if (!l) return null;
                  const bal = balanceOf(inv);
                  return (
                    <tr key={inv.id}>
                      <td data-label="Learner">{l.name}<span className="mono" style={{ display: 'block' }}>{l.adm}</span></td>
                      <td className="mono" data-label="Class">{classById(l.cls).name}</td>
                      <td data-label="Invoiced">{money(inv.total)}</td>
                      <td data-label="Paid">{money(paidOf(inv))}</td>
                      <td data-label="Balance"><b>{money(bal)}</b></td>
                      <td data-label="Status">
                        <span className={`badge ${bal > 0 ? 'warn' : 'good'}`}>
                          {bal > 0 ? 'Owing' : 'Cleared'}
                        </span>
                      </td>
                      <td data-label="Actions">
                        <div className="actions">
                          <button className="btn btn-sm" onClick={() => setStatement({ inv, l })}>Statement</button>
                          <button className="btn btn-ink btn-sm" onClick={() => openPay(inv)}>Pay</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <Empty>No invoice matches these filters.</Empty>
          )}
        </div>
      </div>

      <p style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
        Invoices in the demo carry a tuition line and an activities line. Payments
        can be M-Pesa, bank or cash; each one gets a receipt number on the statement.
      </p>

      {pay && (
        <Modal
          title="Record a payment"
          onClose={() => setPay(null)}
          footer={
            <>
              <button className="btn" onClick={() => setPay(null)}>Cancel</button>
              <button className="btn btn-ink" type="submit" form="pay-form">Save payment</button>
            </>
          }
        >
          <form id="pay-form" onSubmit={savePayment} noValidate>
            <div className="notice">
              {data.learners.find((l) => l.id === pay.learnerId)?.name} · invoiced {money(pay.total)} · balance {money(balanceOf(pay))}
            </div>
            {payError && (
              <div className="form-error" role="alert">
                {payError}
              </div>
            )}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="amount">Amount (Ksh)</label>
                <input
                  id="amount"
                  type="number"
                  min="1"
                  max={balanceOf(pay)}
                  step="1"
                  value={payForm.amount}
                  onChange={(e) => {
                    setPayError('');
                    setPayForm({ ...payForm, amount: e.target.value });
                  }}
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="method">Method</label>
                <select id="method" value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}>
                  <option>M-Pesa</option>
                  <option>Bank</option>
                  <option>Cash</option>
                  <option>Cheque</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="ref">Receipt / reference</label>
              <input
                id="ref"
                value={payForm.ref}
                onChange={(e) => {
                  setPayError('');
                  setPayForm({ ...payForm, ref: e.target.value });
                }}
                placeholder="e.g. QK482913"
              />
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
              The recorded amount cannot be more than the balance. A receipt
              number can only be used once.
            </p>
          </form>
        </Modal>
      )}

      {statement && (
        <Modal
          title={`Statement · ${statement.l.name}`}
          onClose={() => setStatement(null)}
          wide
          footer={
            <>
              <button className="btn" onClick={() => setStatement(null)}>Close</button>
              <button className="btn btn-ink" onClick={() => printStatement(statement.inv, statement.l)}>
                Download / print
              </button>
            </>
          }
        >
          <Statement invoice={statement.inv} learner={statement.l} />
        </Modal>
      )}

      {canManage(role) && !isDemoMode() && <FeeSetup />}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function Statement({ invoice, learner }) {
  const cls = classById(learner.cls);
  return (
    <div className="card" style={{ padding: '1.4rem' }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.9rem' }}>
        <div>
          <b style={{ fontFamily: 'var(--serif)', fontSize: '1.2rem' }}>{learner.name}</b>
          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>
            {cls.name} · {learner.adm} · {invoice.term}
          </div>
        </div>
        <span className={`badge ${balanceOf(invoice) > 0 ? 'warn' : 'good'}`}>
          {balanceOf(invoice) > 0 ? 'Balance ' + money(balanceOf(invoice)) : 'Cleared'}
        </span>
      </div>

      <div className="split-kpi" style={{ marginBottom: '1rem' }}>
        <div><b>{money(invoice.total)}</b><span>Invoiced</span></div>
        <div><b>{money(paidOf(invoice))}</b><span>Paid</span></div>
        <div><b>{money(balanceOf(invoice))}</b><span>Balance</span></div>
      </div>
      <div className="prog"><i style={{ width: `${Math.min(100, (paidOf(invoice) / invoice.total) * 100)}%` }} /></div>

      <div className="table-wrap" style={{ marginTop: '1.2rem' }}>
        <table className="table">
          <thead>
            <tr><th>Item</th><th>Amount</th></tr>
          </thead>
          <tbody>
            {invoice.items.map((it) => (
              <tr key={it.desc}><td data-label="Item">{it.desc}</td><td data-label="Amount">{money(it.amount)}</td></tr>
            ))}
            <tr><td data-label="Total"><b>Total</b></td><td data-label="Amount"><b>{money(invoice.total)}</b></td></tr>
          </tbody>
        </table>
      </div>

      <div className="table-wrap" style={{ marginTop: '1.2rem' }}>
        <table className="table">
          <thead>
            <tr><th>Date</th><th>Method</th><th>Receipt</th><th>Amount</th></tr>
          </thead>
          <tbody>
            {invoice.payments.length ? (
              invoice.payments.map((p) => (
                <tr key={p.id}>
                  <td className="mono" data-label="Date">{p.date}</td>
                  <td data-label="Method">{p.method}</td>
                  <td className="mono" data-label="Receipt">{p.ref}</td>
                  <td data-label="Amount">{money(p.amount)}</td>
                </tr>
              ))
            ) : (
              <tr><td colSpan="4" className="mono" data-label="Payments">No payments recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
