import { useEffect, useState } from 'react';
import { useStore, balanceOf } from '../lib/store.jsx';
import { apiRequest, isDemoMode } from '../lib/api.js';
import { PageHead, Empty, Modal } from './ui.jsx';

export default function Payments() {
  const { session, data } = useStore();
  const [txs, setTxs] = useState([]);
  const [status, setStatus] = useState({ configured: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ phone: '', amount: '', accountReference: 'School Fees', description: 'School fees payment', learnerId: '', invoiceId: '' });
  // Invoices that still owe money, for the learner chosen in the form.
  const owing = (data?.invoices || []).filter((i) => i.learnerId === form.learnerId && balanceOf(i) > 0);
  const pickLearner = (learnerId) => setForm({ ...form, learnerId, invoiceId: '' });
  const pickInvoice = (invoiceId) => {
    const inv = owing.find((i) => i.id === invoiceId);
    setForm({ ...form, invoiceId, amount: inv ? String(balanceOf(inv)) : form.amount });
  };

  const load = async () => {
    if (isDemoMode()) { setError('The demo runs in this browser only. Sign in to use payments.'); return; }
    setBusy(true); setError('');
    try {
      const s = await apiRequest('/api/mpesa/status');
      setStatus(s);
      const r = await apiRequest('/api/mpesa/transactions');
      setTxs(r.transactions || []);
    } catch (e) { setError(e.message || 'Could not load payments.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { load(); }, []);

  const push = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/mpesa/stkpush', { method: 'POST', body: { phone: form.phone, amount: Number(form.amount), accountReference: form.accountReference, description: form.description, ...(form.invoiceId ? { invoiceId: form.invoiceId } : {}) } });
      setModal(null); await load();
    } catch (e) { setError(e.message || 'Could not initiate payment.'); }
  };

  return (
    <div className="page">
      <PageHead eyebrow={`${txs.length} transactions`} title="M-Pesa payments" sub="Initiate STK Push payments and track results."
        actions={<button className="btn btn-ink btn-sm" onClick={() => { setError(''); setModal('push'); }} disabled={!status.configured}>+ STK Push</button>} />
      {!status.configured && <p style={{ color: 'crimson', marginBottom: '1rem' }}>M-Pesa is not configured on the server.</p>}
      {error && <p style={{ color: 'crimson', marginBottom: '1rem' }}>{error}</p>}
      <div className="panel">
        <div className="panel-head"><h3>Transactions</h3><button className="btn btn-sm" onClick={load} disabled={busy}>Refresh</button></div>
        <div className="table-wrap">
          {txs.length ? (
            <table className="table">
              <thead><tr><th>Phone</th><th>Amount</th><th>Reference</th><th>Status</th><th>Receipt</th><th>Invoice</th><th>Date</th></tr></thead>
              <tbody>
                {txs.map((t) => (
                  <tr key={t.id}>
                    <td data-label="Phone">{t.phone}</td>
                    <td data-label="Amount">{t.amount}</td>
                    <td data-label="Reference">{t.accountReference}</td>
                    <td data-label="Status">{t.status}</td>
                    <td data-label="Receipt">{t.mpesaReceipt || '—'}</td>
                    <td data-label="Invoice">{t.invoiceId ? (t.credited ? 'Credited' : t.status === 'success' ? 'Record by hand' : 'Linked') : '—'}</td>
                    <td data-label="Date">{new Date(t.createdAt).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>No transactions yet.</Empty>}
        </div>
      </div>
      {modal === 'push' && (
        <Modal title="Initiate STK Push" onClose={() => setModal(null)} footer={<><button className="btn" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-ink" form="push-form" type="submit">Send</button></>}>
          <form id="push-form" onSubmit={push} noValidate>
            <div className="field"><label>Learner (optional)</label>
              <select value={form.learnerId} onChange={(e) => pickLearner(e.target.value)}>
                <option value="">No invoice, record by hand later</option>
                {(data?.learners || []).map((l) => <option key={l.id} value={l.id}>{l.name} ({l.adm})</option>)}
              </select>
            </div>
            {form.learnerId && (
              <div className="field"><label>Invoice to credit</label>
                <select value={form.invoiceId} onChange={(e) => pickInvoice(e.target.value)}>
                  <option value="">{owing.length ? 'Choose an invoice' : 'No unpaid invoice for this learner'}</option>
                  {owing.map((i) => <option key={i.id} value={i.id}>{i.term}: balance {balanceOf(i)} Ksh</option>)}
                </select>
              </div>
            )}
            <div className="field"><label>Phone (2547...)</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoFocus /></div>
            <div className="field"><label>Amount</label><input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            <div className="field"><label>Account reference</label><input value={form.accountReference} onChange={(e) => setForm({ ...form, accountReference: e.target.value })} /></div>
            <div className="field"><label>Description</label><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          </form>
        </Modal>
      )}
    </div>
  );
}