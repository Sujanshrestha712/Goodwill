import { Fragment, useEffect, useRef, useState } from 'react';
import api, { npr, dueBadge } from '../../api.js';
import StatusBadge, { PaymentBadge, DueBadge } from '../../components/StatusBadge.jsx';
import NepaliDateInput from '../../components/NepaliDateInput.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  CloseIcon, MemberIcon, DateIcon, MailIcon, NotesIcon,
  PhotoIcon, SignatureIcon, CheckIcon,
} from '../../components/Icons.jsx';

const STATUSES = ['Received', 'Picked Up', 'In Progress', 'Ready', 'Out for Delivery', 'Delivered', 'Cancelled'];
const WORKFLOW = ['Received', 'Picked Up', 'In Progress', 'Ready', 'Out for Delivery', 'Delivered'];
const TERMINAL = ['Delivered', 'Cancelled'];

// Mirrors the backend's isForwardStatusMove: only the current status and
// whatever comes later in the workflow are real options, plus Cancelled —
// so the dropdown itself can't offer a move the server would now reject.
function statusOptionsFor(current) {
  if (TERMINAL.includes(current)) return [current];
  return [...WORKFLOW.slice(WORKFLOW.indexOf(current)), 'Cancelled'];
}

// Once an order is Delivered or Cancelled, its delivery date is no longer
// something to chase — only flag urgency while it's still in flight.
const ACTIVE_FOR_DELIVERY = ['Received', 'Picked Up', 'In Progress', 'Ready', 'Out for Delivery'];
const deliveryUrgency = (o) => (ACTIVE_FOR_DELIVERY.includes(o.status) ? dueBadge(o.deliveryDate, 'Delivery', 2) : null);

// Inline "set the real price" control for a range-priced item once it's been
// handled and its actual condition/size is known.
function FinalizePriceRow({ order, item, onFinalized }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    const price = Number(value);
    if (!Number.isFinite(price) || price <= 0) return setError('Enter a valid price.');
    setError(''); setBusy(true);
    try {
      const updated = await api.finalizeItemPrice(order.id, item.id, price);
      onFinalized(updated);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2 mt-1">
      <span className="text-accent-600">{item.name} × {item.qty} — {npr(item.priceMin)}–{npr(item.priceMax)} (pending)</span>
      <input
        type="number" placeholder="Final price" value={value} onChange={(e) => setValue(e.target.value)}
        className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs"
      />
      <button onClick={submit} disabled={busy} className="btn-blue !py-1 !px-2 text-xs">{busy ? '…' : 'Set price'}</button>
      {error && <span className="text-red-500">{error}</span>}
    </div>
  );
}

const PAGE_SIZE = 50;

export default function AdminOrders() {
  useDocumentTitle('Admin · Orders');
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0); // 0-indexed
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [filters, setFilters] = useState({ status: '', q: '', from: '', to: '' });
  const [statusError, setStatusError] = useState('');

  async function load() {
    setLoading(true);
    const params = { ...filters, limit: PAGE_SIZE, offset: page * PAGE_SIZE };
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v || v === 0)).toString();
    try {
      const res = await api.adminOrders(qs ? `?${qs}` : '');
      setOrders(res.orders);
      setTotal(res.total);
    } finally {
      setLoading(false);
    }
  }

  // A new search/filter should always jump back to page 1 — staying on page
  // 4 of a search that now only has 1 result would just show "no orders."
  function updateFilters(patch) {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  }

  // Skip the very first run so mount doesn't fire load() twice (once here,
  // once from the debounce below) — same guard pattern already used in
  // Checkout.jsx for the equivalent case.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; load(); return; }
    const t = setTimeout(load, 300); // debounce filters; page changes apply immediately
    return () => clearTimeout(t);
  }, [filters, page]); // eslint-disable-line

  async function changeStatus(id, status) {
    setStatusError('');
    try {
      const updated = await api.setOrderStatus(id, status);
      setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
    } catch (e) {
      setStatusError(e.message);
    }
  }
  async function togglePayment(order) {
    const next = order.payment.status === 'paid' ? 'unpaid' : 'paid';
    const updated = await api.setPaymentStatus(order.id, next);
    setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
  }
  function onFinalized(updated) {
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  }

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-1">Orders</h1>
      <p className="text-slate-500 mb-5">Manage and update customer orders. Status changes appear live on the customer's tracking page.</p>

      {/* Filters */}
      <div className="card p-4 mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input aria-label="Search by name, phone, or order ID" className="input" placeholder="Search name, phone, order ID…" value={filters.q} onChange={(e) => updateFilters({ q: e.target.value })} />
        <select aria-label="Filter by status" className="input" value={filters.status} onChange={(e) => updateFilters({ status: e.target.value })}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <label><span className="sr-only">From date</span><NepaliDateInput className="input" value={filters.from} onChange={(e) => updateFilters({ from: e.target.value })} placeholder="From date" /></label>
        <label><span className="sr-only">To date</span><NepaliDateInput className="input" value={filters.to} onChange={(e) => updateFilters({ to: e.target.value })} placeholder="To date" /></label>
      </div>

      {statusError && (
        <div className="card p-3 mb-4 border-red-200 bg-red-50 text-red-700 text-sm flex items-center justify-between gap-3">
          <span>{statusError}</span>
          <button onClick={() => setStatusError('')} className="text-red-400 hover:text-red-600" aria-label="Dismiss"><CloseIcon size={16} /></button>
        </div>
      )}

      {loading ? (
        <div className="text-slate-400 py-10 text-center">Loading orders…</div>
      ) : orders.length === 0 ? (
        <div className="card p-10 text-center text-slate-400">No orders match your filters.</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead className="bg-brand-50 text-brand-700 text-left">
              <tr>
                <th className="p-3">Order</th><th className="p-3">Customer</th><th className="p-3">Total</th>
                <th className="p-3">Payment</th><th className="p-3">Delivery</th><th className="p-3">Status</th><th className="p-3">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((o) => {
                const urgency = deliveryUrgency(o);
                return (
                <Fragment key={o.id}>
                  <tr
                    className="hover:bg-slate-50 cursor-pointer"
                    tabIndex={0}
                    role="button"
                    aria-expanded={expanded === o.id}
                    onClick={() => setExpanded(expanded === o.id ? null : o.id)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return; // let a focused child (select/button) handle its own keys
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpanded(expanded === o.id ? null : o.id);
                      }
                    }}
                  >
                    <td className="p-3">
                      <div className="font-mono font-semibold">{o.id}</div>
                      <div className="text-xs text-slate-400">{o.billNo} · {new Date(o.createdAt).toLocaleDateString()}</div>
                    </td>
                    <td className="p-3"><div className="font-medium">{o.customer.name}</div><div className="text-xs text-slate-400">{o.customer.phone}</div></td>
                    <td className="p-3 font-semibold">
                      {npr(o.totals.grandTotal)}
                      {o.totals.hasPending && <span className="ml-1 badge bg-accent-100 text-accent-700 align-middle">+ pending</span>}
                    </td>
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => togglePayment(o)} title="Toggle paid/unpaid"><PaymentBadge method={o.payment.method} status={o.payment.status} /></button>
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <div className="text-xs text-slate-600">{o.deliveryDate}</div>
                      {urgency && <DueBadge due={urgency} className="mt-1" />}
                    </td>
                    <td className="p-3"><StatusBadge status={o.status} /></td>
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <select aria-label={`Update status for order ${o.id}`} className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs" value={o.status} disabled={TERMINAL.includes(o.status)} onChange={(e) => changeStatus(o.id, e.target.value)}>
                        {statusOptionsFor(o.status).map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                  {expanded === o.id && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={7} className="p-4">
                        <div className="grid md:grid-cols-3 gap-4 text-xs">
                          <div>
                            <div className="font-semibold text-slate-600 mb-1">Items</div>
                            {o.items.map((i) =>
                              i.priceType === 'range' && i.finalPriceNPR == null ? (
                                <FinalizePriceRow key={i.id} order={o} item={i} onFinalized={onFinalized} />
                              ) : (
                                <div key={i.id}>
                                  {i.name} × {i.qty} — {npr((i.priceType === 'range' ? i.finalPriceNPR : i.priceNPR) * i.qty)}
                                  {i.priceType === 'range' && <span className="text-slate-400"> (was {npr(i.priceMin)}–{npr(i.priceMax)})</span>}
                                </div>
                              )
                            )}
                            {o.totals.amountDueNow > 0 ? (
                              <div className="mt-2 text-brand-700 font-medium">
                                Paid now ({o.totals.depositPercent}%): {npr(o.totals.amountDueNow)}
                                {o.totals.amountDueAtDelivery > 0 && <span className="text-slate-500 font-normal"> · Due at delivery: {npr(o.totals.amountDueAtDelivery)}</span>}
                              </div>
                            ) : o.totals.amountDueAtDelivery > 0 ? (
                              <div className="mt-2 text-brand-700 font-medium">
                                No deposit · collect {npr(o.totals.amountDueAtDelivery)} in cash at delivery
                              </div>
                            ) : null}
                            {o.membershipId && (
                              <div className="mt-1 text-brand-600"><MemberIcon size={12} className="mr-1" />{o.membershipId} · +{o.pointsEarned} pts</div>
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-600 mb-1">Pickup</div>
                            <div>{o.addresses.pickup.text}</div>
                            {o.addresses.pickup.lat && <div className="text-slate-400">{o.addresses.pickup.lat.toFixed(4)}, {o.addresses.pickup.lng.toFixed(4)}</div>}
                            <div className="mt-1"><DateIcon size={12} className="mr-1" />{o.pickup.date} {o.pickup.time}</div>
                          </div>
                          <div>
                            <div className="font-semibold text-slate-600 mb-1">Delivery</div>
                            <div>{o.addresses.delivery.text}</div>
                            {o.addresses.delivery.lat && <div className="text-slate-400">{o.addresses.delivery.lat.toFixed(4)}, {o.addresses.delivery.lng.toFixed(4)}</div>}
                            <div className="mt-1"><DateIcon size={12} className="mr-1" />Requested: {o.deliveryDate}</div>
                            {o.customer.email && <div className="mt-1"><MailIcon size={12} className="mr-1" />{o.customer.email}</div>}
                            {o.notes && <div className="mt-1 text-slate-600"><NotesIcon size={12} className="mr-1" />{o.notes}</div>}
                          </div>
                        </div>

                        {o.status === 'Cancelled' && o.cancelReason && (
                          <div className="mt-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2">
                            <b>Cancellation reason:</b> {o.cancelReason}
                          </div>
                        )}

                        {/* Payment screenshot (online payers) — verify, then mark paid via the badge above. */}
                        {o.payment?.proofUrl && (
                          <div className="mt-4 border-t pt-3">
                            <div className="font-semibold text-slate-600 mb-1 text-xs">
                              Payment screenshot — {(o.payment.channel || o.payment.method).toUpperCase()} ({o.payment.status})
                              {o.totals.amountDueNow != null && <> · expect {npr(o.totals.amountDueNow)}</>}
                            </div>
                            <a href={o.payment.proofUrl} target="_blank" rel="noreferrer" title="Open full size">
                              <img src={o.payment.proofUrl} alt="Payment screenshot" className="max-h-56 rounded-lg border border-slate-200" />
                            </a>
                            {o.payment.status !== 'paid' && (
                              <div className="mt-2">
                                <button onClick={() => togglePayment(o)} className="btn-blue !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5">Mark as paid <CheckIcon size={13} /></button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Condition photos delivery staff attached (damage, or anything worth noting). */}
                        {o.photos?.length > 0 && (
                          <div className="mt-4 border-t pt-3">
                            <div className="font-semibold text-slate-600 mb-1 text-xs inline-flex items-center gap-1"><PhotoIcon size={13} /> Condition photos from delivery</div>
                            <div className="flex flex-wrap gap-2">
                              {o.photos.map((p, i) => (
                                <a key={i} href={p.url} target="_blank" rel="noreferrer" title="Open full size">
                                  <img src={p.url} alt="Condition photo" className="w-20 h-20 object-cover rounded-lg border border-slate-200" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}

                        {o.signature && (
                          <div className="mt-4 border-t pt-3">
                            <div className="font-semibold text-slate-600 mb-1 text-xs inline-flex items-center gap-1"><SignatureIcon size={13} /> Customer signature at delivery</div>
                            <a href={o.signature.url} target="_blank" rel="noreferrer" title="Open full size">
                              <img src={o.signature.url} alt="Customer signature" className="h-16 bg-white rounded-lg border border-slate-200" />
                            </a>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
                );
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between gap-3 flex-wrap p-3 border-t border-slate-100 text-sm">
            <span className="text-slate-500">
              Showing {page * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE + orders.length, total)} of {total}
            </span>
            <div className="flex gap-2">
              <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="btn-outline !py-1.5 !px-3 text-xs disabled:opacity-40 disabled:cursor-not-allowed">
                ← Previous
              </button>
              <button onClick={() => setPage((p) => p + 1)} disabled={(page + 1) * PAGE_SIZE >= total} className="btn-outline !py-1.5 !px-3 text-xs disabled:opacity-40 disabled:cursor-not-allowed">
                Next →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
