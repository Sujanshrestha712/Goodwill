import { useEffect, useRef, useState } from 'react';
import api from '../../api.js';
import { fileToCompressedDataUrl } from '../../utils/image.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Dot, BankIcon, CheckIcon } from '../../components/Icons.jsx';

// QR codes stay small and lossless (png) — mirrors the pattern used for
// profile photos, but without JPEG artifacts that risk breaking scannability.
const toQrDataUrl = (file) => fileToCompressedDataUrl(file, 640, 0.85, 'image/png');

const METHODS = [
  { id: 'esewa', label: 'eSewa', dotClass: 'bg-[#60bb46]', placeholder: '/qr/esewa.svg' },
  { id: 'khalti', label: 'Khalti', dotClass: 'bg-[#5c2d91]', placeholder: '/qr/khalti.svg' },
];

function QrCard({ method, label, dotClass, placeholder, qr, onUploaded, onRemoved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please select an image file.');
    setError(''); setBusy(true);
    try {
      const dataUrl = await toQrDataUrl(file);
      const updated = await api.setPaymentQr(method, { dataUrl });
      onUploaded(updated);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    if (!confirm(`Remove the custom ${label} QR? Customers will see the default placeholder again.`)) return;
    setError(''); setBusy(true);
    try {
      await api.deletePaymentQr(method);
      onRemoved(method);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const isCustom = !!qr?.url;

  return (
    <div className="card p-6 flex flex-col items-center text-center">
      <div className="mb-1"><Dot className={dotClass} size={14} /></div>
      <h3 className="font-bold text-lg mb-3">{label}</h3>

      <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 grid place-items-center w-full">
        <img src={qr?.url || placeholder} alt={`${label} QR`} className="w-44 h-44 object-contain" />
      </div>

      <div className="mt-2 text-xs">
        {isCustom ? (
          <span className="badge bg-emerald-100 text-emerald-700">
            Custom QR set{qr?.updatedAt ? ` · ${new Date(qr.updatedAt).toLocaleString()}` : ''}
          </span>
        ) : (
          <span className="badge bg-slate-100 text-slate-500">Using default placeholder</span>
        )}
      </div>

      {error && <div className="mt-2 text-xs text-red-600">{error}</div>}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <label className={`btn-primary text-sm cursor-pointer ${busy ? 'opacity-60 pointer-events-none' : ''}`}>
          {busy ? 'Uploading…' : isCustom ? 'Replace QR' : 'Upload QR'}
          <input type="file" accept="image/*" className="hidden" onChange={onSelect} disabled={busy} />
        </label>
        {isCustom && (
          <button onClick={onRemove} disabled={busy} className="btn-outline text-sm">
            Remove
          </button>
        )}
      </div>
    </div>
  );
}

const emptyBankForm = { bankName: '', accountName: '', accountNumber: '', branch: '' };

function BankCard({ bank, onSaved }) {
  const [form, setForm] = useState(emptyBankForm);
  const [newQr, setNewQr] = useState(''); // pending, not-yet-saved data URL
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef(null);

  useEffect(() => {
    setForm({
      bankName: bank?.bankName || '',
      accountName: bank?.accountName || '',
      accountNumber: bank?.accountNumber || '',
      branch: bank?.branch || '',
    });
  }, [bank]);

  useEffect(() => () => clearTimeout(savedTimer.current), []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSelectQr(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please select an image file.');
    setError('');
    try {
      setNewQr(await toQrDataUrl(file));
    } catch (e) {
      setError(e.message);
    }
  }

  async function save() {
    setError(''); setSaved(false);
    if (!form.bankName.trim() || !form.accountName.trim() || !form.accountNumber.trim()) {
      return setError('Bank name, account name and account number are required.');
    }
    setBusy(true);
    try {
      const payload = { ...form };
      if (newQr) payload.dataUrl = newQr;
      const updated = await api.setPaymentQr('bank', payload);
      onSaved(updated);
      setNewQr('');
      setSaved(true);
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeQr() {
    setError(''); setBusy(true);
    try {
      const updated = await api.setPaymentQr('bank', { ...form, removeQr: true });
      onSaved(updated);
      setNewQr('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeAll() {
    if (!confirm('Remove all bank transfer details? Customers will no longer see Bank Transfer as a payment option.')) return;
    setError(''); setBusy(true);
    try {
      await api.deletePaymentQr('bank');
      onSaved(null);
      setForm(emptyBankForm);
      setNewQr('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const isSet = !!bank?.bankName;
  const qrPreview = newQr || bank?.url;

  return (
    <div className="card p-6">
      <div className="flex items-center gap-2 mb-1">
        <BankIcon size={22} className="text-brand-700" />
        <h3 className="font-bold text-lg">Bank Transfer</h3>
        {isSet ? (
          <span className="badge bg-emerald-100 text-emerald-700 ml-1">Live at checkout</span>
        ) : (
          <span className="badge bg-slate-100 text-slate-500 ml-1">Not set — hidden at checkout</span>
        )}
      </div>
      <p className="text-sm text-slate-500 mb-4">
        Account details customers transfer to, plus an optional QR (e.g. ConnectIPS / NepalPay). Like eSewa
        and Khalti, customers upload a screenshot at checkout for you to verify.
      </p>

      <div className="grid sm:grid-cols-2 gap-6">
        <div className="space-y-3">
          <div>
            <label htmlFor="qr-bank-name" className="label">Bank name *</label>
            <input id="qr-bank-name" className="input" value={form.bankName} onChange={set('bankName')} placeholder="e.g. Nepal Investment Mega Bank" />
          </div>
          <div>
            <label htmlFor="qr-account-name" className="label">Account name *</label>
            <input id="qr-account-name" className="input" value={form.accountName} onChange={set('accountName')} placeholder="e.g. Goodwill Drycleaners" />
          </div>
          <div>
            <label htmlFor="qr-account-number" className="label">Account number *</label>
            <input id="qr-account-number" className="input" value={form.accountNumber} onChange={set('accountNumber')} placeholder="e.g. 01234567890123" />
          </div>
          <div>
            <label htmlFor="qr-branch" className="label">Branch (optional)</label>
            <input id="qr-branch" className="input" value={form.branch} onChange={set('branch')} placeholder="e.g. New Baneshwor" />
          </div>
        </div>

        <div className="flex flex-col items-center text-center">
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 grid place-items-center w-full flex-1">
            {qrPreview ? (
              <img src={qrPreview} alt="Bank QR" className="w-40 h-40 object-contain" />
            ) : (
              <div className="text-xs text-slate-400 py-10 px-4">No QR added — optional, customers can still transfer using the account details.</div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <label className="btn-outline text-sm cursor-pointer">
              {qrPreview ? 'Replace QR' : 'Add QR'}
              <input type="file" accept="image/*" className="hidden" onChange={onSelectQr} />
            </label>
            {bank?.url && !newQr && (
              <button onClick={removeQr} disabled={busy} className="text-xs text-slate-400 hover:text-red-600">Remove QR</button>
            )}
          </div>
        </div>
      </div>

      {error && <div className="mt-3 text-xs text-red-600">{error}</div>}
      {saved && <div className="mt-3 text-xs text-emerald-600 inline-flex items-center gap-1"><CheckIcon size={12} /> Saved.</div>}

      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={save} disabled={busy} className="btn-primary text-sm">{busy ? 'Saving…' : 'Save Bank Details'}</button>
        {isSet && <button onClick={removeAll} disabled={busy} className="btn-outline text-sm">Remove All</button>}
      </div>
    </div>
  );
}

export default function AdminPaymentQR() {
  useDocumentTitle('Admin · Payment Methods');
  const [qr, setQr] = useState({ esewa: null, khalti: null });
  const [bank, setBank] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await api.getPaymentQr();
      setQr({
        esewa: res.esewa ? { url: res.esewa } : null,
        khalti: res.khalti ? { url: res.khalti } : null,
      });
      setBank(res.bank?.bankName ? res.bank : null);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-1">Payment Methods</h1>
      <p className="text-slate-500 mb-6">
        What customers see at checkout for eSewa, Khalti and Bank Transfer. Upload your shop's real QR
        codes and account details here — until you do, customers see placeholders.
      </p>

      {loading ? (
        <div className="text-slate-400 py-10 text-center">Loading…</div>
      ) : (
        <div className="max-w-3xl space-y-5">
          <div className="grid sm:grid-cols-2 gap-5">
            {METHODS.map((m) => (
              <QrCard
                key={m.id}
                method={m.id}
                label={m.label}
                dotClass={m.dotClass}
                placeholder={m.placeholder}
                qr={qr[m.id]}
                onUploaded={(updated) => setQr((q) => ({ ...q, [m.id]: updated }))}
                onRemoved={(method) => setQr((q) => ({ ...q, [method]: null }))}
              />
            ))}
          </div>

          <BankCard bank={bank} onSaved={setBank} />
        </div>
      )}
    </div>
  );
}
