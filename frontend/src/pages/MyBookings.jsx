import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import api, { npr } from '../api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import PhoneInput from '../components/PhoneInput.jsx';
import { loadOrders, mergeOrders, isTerminal } from '../orderHistory.js';
import {
  PackageIcon, CartIcon, SmsIcon, WarningIcon, SuccessIcon,
  DevModeIcon, DateIcon, MemberIcon,
} from '../components/Icons.jsx';

// Orders placed from this device, with no account and no Order ID to keep.
// Membership is a loyalty scheme, not a prerequisite for seeing your own
// bookings, and most customers never join — before this they had to save the
// Order ID out of the confirmation page or lose the order entirely.
//
// Two sources, in this order:
//   1. localStorage, written when the order was placed. Instant, offline,
//      no request, nothing on the server.
//   2. Phone + OTP recovery, for a new device or a cleared browser. Gated on
//      a real code because a phone number is not a secret and the order IDs
//      it returns are (see POST /api/orders/mine).
const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

// The BOOKINGS half of the "Your Orders" page (see YourOrders.jsx) — what you
// have already ordered, beside a Cart tab holding what you have not. Renders
// the panel only; heading, tabs and document title belong to the shell.
// onCount lets the shell label its tab without loading this list twice.
export default function BookingsPanel({ onCount }) {
  const [orders, setOrders] = useState(() => loadOrders());
  const [recovering, setRecovering] = useState(false);
  const [phone, setPhone] = useState('+977');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovered, setRecovered] = useState(0);

  useEffect(() => { onCount?.(orders.length); }, [orders.length, onCount]);

  // Only orders that can still move are re-checked. Delivered and Cancelled
  // are final, so their stored snapshot stays correct forever — which keeps
  // this to a request or two instead of one per order, against a /track
  // endpoint deliberately capped at 40 lookups per IP per 15 minutes.
  const stale = useMemo(() => orders.filter((o) => !isTerminal(o.status)).slice(0, 6), [orders]);

  useEffect(() => {
    if (stale.length === 0) return undefined;
    let cancelled = false;
    (async () => {
      const fresh = [];
      for (const o of stale) {
        try {
          const live = await api.trackOrder(o.id);
          fresh.push({
            id: live.id, billNo: live.billNo, createdAt: live.createdAt, status: live.status,
            deliveryDate: live.deliveryDate, grandTotal: live.totals?.grandTotal,
            hasPending: live.totals?.hasPending === true,
            itemNames: (live.items ?? []).map((i) => (i.qty > 1 ? `${i.name} × ${i.qty}` : i.name)),
          });
        } catch {
          // 404 (order purged) or 429 (lookup cap) — keep the stored snapshot
          // rather than blanking a row the customer can still see.
        }
      }
      if (!cancelled && fresh.length) setOrders(mergeOrders(fresh));
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function sendCode() {
    setError(''); setBusy(true);
    try {
      const res = await api.sendOtp(phone, '', 'sms');
      setSent(true);
      setCode('');
      if (res.devCode) setDevCode(res.devCode);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyAndFetch() {
    setError(''); setBusy(true);
    try {
      await api.verifyOtp(phone, code);
      const { orders: found } = await api.myOrders(phone);
      setOrders(mergeOrders(found));
      setRecovered(found.length);
      setRecovering(false);
      setSent(false);
      setCode('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 mb-5">
        <p className="text-slate-500 text-sm">Orders you placed on this device. No account needed.</p>
        <Link to="/track" className="text-sm font-medium text-brand-700 hover:underline shrink-0">Have an Order ID?</Link>
      </div>

      {recovered > 0 && (
        <div className="mb-5 rounded-xl bg-green-50 border border-green-200 text-green-700 px-4 py-3 text-sm flex items-center gap-2">
          <SuccessIcon size={15} /> Found {recovered} order{recovered === 1 ? '' : 's'} for that number.
        </div>
      )}

      {orders.length === 0 ? (
        <div className="card p-10 text-center">
          <PackageIcon size={40} strokeWidth={1.3} className="mx-auto text-slate-300" />
          <h2 className="mt-3 font-bold text-lg">No bookings on this device yet</h2>
          <p className="mt-1 text-slate-500 text-sm">
            Orders you place here will show up on this page automatically.
          </p>
          <Link to="/services" className="btn-primary mt-5 inline-flex items-center gap-2">
            <CartIcon size={16} /> Browse Services
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((o, i) => (
            <motion.div
              key={o.id}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
              className="card p-5"
            >
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <span className="font-mono font-extrabold text-brand-800">#{o.id}</span>
                <StatusBadge status={o.status} />
                {o.createdAt && <span className="text-xs text-slate-400">{fmtDate(o.createdAt)}</span>}
              </div>
              {o.itemNames?.length > 0 && (
                <p className="text-sm text-slate-600">{o.itemNames.join(', ')}</p>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                  {o.grandTotal != null && (
                    <span className="font-semibold text-accent-600">
                      {npr(o.grandTotal)}{o.hasPending && <span className="font-normal text-xs text-accent-600"> + items priced at delivery</span>}
                    </span>
                  )}
                  {o.deliveryDate && (
                    <span className="ml-3 text-xs text-slate-400"><DateIcon size={12} className="mr-1" />Back by {o.deliveryDate}</span>
                  )}
                </div>
                <Link to={`/track?order=${o.id}`} className="btn-outline !py-1.5 !px-4 text-sm">Track</Link>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Recovery. Deliberately understated — most people never need it. */}
      <div className="mt-8 card p-5">
        {!recovering ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">Ordered on another phone, or cleared your browser?</p>
            <button onClick={() => { setRecovering(true); setError(''); }} className="btn-ghost !py-1.5 !px-4 text-sm inline-flex items-center gap-2">
              <SmsIcon size={14} /> Find my orders
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <h2 className="font-bold">Find your orders</h2>
              <p className="text-sm text-slate-500">
                We'll text a 6-digit code to the number you booked with. We ask for it because
                anyone could type your phone number — the code proves it's you.
              </p>
            </div>

            <div>
              <label className="label" htmlFor="recover-phone">Your phone number</label>
              <PhoneInput id="recover-phone" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={sent} />
            </div>

            {sent && (
              <>
                {devCode && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 text-xs">
                    <DevModeIcon size={13} /> Dev/mock mode — your code is <b>{devCode}</b>.
                  </div>
                )}
                <div>
                  <label className="label" htmlFor="recover-code">6-digit code</label>
                  <input
                    id="recover-code" className="input text-center text-2xl tracking-[0.5em] font-bold"
                    maxLength={6} placeholder="••••••" value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  />
                </div>
              </>
            )}

            {error && (
              <p className="text-sm text-red-600 flex items-start gap-1.5"><WarningIcon size={14} className="mt-0.5" /> {error}</p>
            )}

            <div className="flex flex-wrap gap-2">
              {!sent ? (
                <button onClick={sendCode} disabled={busy || phone.length !== 14} className="btn-primary !py-2 text-sm">
                  {busy ? 'Sending…' : 'Send code'}
                </button>
              ) : (
                <>
                  <button onClick={verifyAndFetch} disabled={busy || code.length !== 6} className="btn-primary !py-2 text-sm">
                    {busy ? 'Checking…' : 'Show my orders'}
                  </button>
                  <button onClick={sendCode} disabled={busy} className="btn-ghost !py-2 text-sm">Resend</button>
                </>
              )}
              <button onClick={() => { setRecovering(false); setSent(false); setError(''); }} className="btn-ghost !py-2 text-sm">Cancel</button>
            </div>
          </div>
        )}
      </div>

      <p className="mt-6 text-center text-xs text-slate-400">
        <MemberIcon size={12} className="mr-1" />
        Joining <Link to="/membership/signup" className="text-brand-700 hover:underline">Goodwill Membership</Link> keeps
        your history on every device, and earns points on each order.
      </p>
    </div>
  );
}
