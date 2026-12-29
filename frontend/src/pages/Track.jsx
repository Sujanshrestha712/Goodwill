import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import api, { npr, shortAddress } from '../api.js';
import StatusBadge, { PaymentBadge } from '../components/StatusBadge.jsx';
import CancelOrderControl from '../components/CancelOrderControl.jsx';
import {
  PendingIcon, CheckIcon, WarningIcon, LocationIcon, DeliveryIcon,
  DateIcon, NotesIcon, PhotoIcon, SignatureIcon,
} from '../components/Icons.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const FLOW = ['Received', 'Picked Up', 'In Progress', 'Ready', 'Out for Delivery', 'Delivered'];

export default function Track() {
  const [params] = useSearchParams();
  const [id, setId] = useState(params.get('order') || '');
  const [order, setOrder] = useState(null);
  useDocumentTitle(order ? `Order ${order.id}` : 'Track Your Order');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function lookup(e) {
    e?.preventDefault();
    if (!id.trim()) return;
    setLoading(true); setError(''); setOrder(null);
    try {
      setOrder(await api.trackOrder(id.trim()));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Auto-lookup if ?order= is present in the URL
  useEffect(() => { if (params.get('order')) lookup(); }, []); // eslint-disable-line

  const currentIdx = order ? FLOW.indexOf(order.status) : -1;

  return (
    <div className="section pt-8 pb-12 max-w-3xl">
      <div className="text-center">
        <h1 className="text-4xl font-extrabold">Track Your <span className="text-gradient">Order</span></h1>
        <p className="mt-3 text-slate-600">Enter your Order ID to see live status.</p>
      </div>

      <form onSubmit={lookup} className="mt-8 flex gap-2 max-w-md mx-auto">
        <input aria-label="Order ID" className="input" placeholder="e.g. 10482K" value={id} onChange={(e) => setId(e.target.value)} />
        <button className="btn-primary" disabled={loading}>{loading ? '…' : 'Track'}</button>
      </form>

      {error && <div className="mt-6 text-center text-red-500">{error}</div>}

      {order && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mt-10 space-y-6">
          <div className="card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm text-slate-500">Order {order.billNo}</div>
                <div className="font-extrabold text-lg">ID: {order.id}</div>
              </div>
              <div className="flex gap-2">
                <StatusBadge status={order.status} />
                <PaymentBadge method={order.payment.method} status={order.payment.status} />
              </div>
            </div>

            {order.status === 'Received' && (
              <p className="mt-3 text-sm text-accent-600 bg-accent-50 rounded-lg px-3 py-2">
                <PendingIcon size={14} /> Pickup in progress — our delivery partner will collect your items soon.
              </p>
            )}

            {order.status !== 'Cancelled' ? (
              <div className="mt-8">
                <div className="relative flex justify-between">
                  <div className="absolute top-4 left-0 right-0 h-1 bg-slate-200 rounded" />
                  <div className="absolute top-4 left-0 h-1 bg-gradient-to-r from-brand-600 to-accent-500 rounded transition-all duration-700"
                    style={{ width: `${(currentIdx / (FLOW.length - 1)) * 100}%` }} />
                  {FLOW.map((s, i) => (
                    <div key={s} className="relative z-10 flex flex-col items-center flex-1">
                      <div className={`w-8 h-8 rounded-full grid place-items-center text-xs font-bold border-2 transition-colors ${
                        i <= currentIdx ? 'bg-brand-700 border-brand-700 text-white shadow' : 'bg-white border-slate-300 text-slate-400'
                      }`}>
                        {i <= currentIdx ? <CheckIcon size={14} strokeWidth={3} /> : i + 1}
                      </div>
                      <span className={`mt-2 text-[10px] sm:text-xs text-center font-medium ${i <= currentIdx ? 'text-brand-700' : 'text-slate-400'}`}>{s}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-6 rounded-xl bg-red-50 text-red-700 px-4 py-3 text-center font-medium">
                This order was cancelled.{order.cancelReason && <span className="block mt-1 text-sm font-normal">Reason: {order.cancelReason}</span>}
              </div>
            )}
          </div>

          <div className="card p-6">
            <h3 className="font-bold mb-3">Items</h3>
            <div className="divide-y text-sm">
              {order.items.map((i) => {
                const pending = i.priceType === 'range' && i.finalPriceNPR == null;
                const rate = i.priceType === 'range' ? i.finalPriceNPR : i.priceNPR;
                return (
                  <div key={i.id} className="py-2 flex justify-between">
                    <span>{i.name} × {i.qty}</span>
                    <span className="font-medium">{pending ? <span className="text-xs text-accent-600">To be declared</span> : npr(rate * i.qty)}</span>
                  </div>
                );
              })}
              {!order.totals.hasPending && (
                <div className="py-2 flex justify-between font-extrabold"><span>Total</span><span className="text-accent-600">{npr(order.totals.grandTotal)}</span></div>
              )}
              {order.totals.amountDueNow > 0 ? (
                <>
                  <div className={`py-1 flex justify-between text-brand-700 font-semibold${order.totals.hasPending ? ' border-t pt-2' : ''}`}><span>Paid now ({order.totals.depositPercent}%)</span><span>{npr(order.totals.amountDueNow)}</span></div>
                  {!order.totals.hasPending && order.totals.amountDueAtDelivery > 0 && (
                    <div className="py-1 flex justify-between"><span className="text-slate-500">Due at delivery</span><span>{npr(order.totals.amountDueAtDelivery)}</span></div>
                  )}
                </>
              ) : order.totals.amountDueAtDelivery > 0 ? (
                // No deposit on this order — show the cash due instead of a
                // meaningless "Paid now (0%) Rs 0" line.
                <div className={`py-1 flex justify-between text-brand-700 font-semibold${order.totals.hasPending ? ' border-t pt-2' : ''}`}><span>Due at delivery (cash)</span><span>{npr(order.totals.amountDueAtDelivery)}</span></div>
              ) : null}
            </div>
            {order.totals.hasPending && (
              <p className="mt-2 text-xs text-accent-600 bg-accent-50 rounded-lg px-3 py-2">
                <WarningIcon size={13} /> {order.items.filter((i) => i.priceType === 'range' && i.finalPriceNPR == null).map((i) => i.name).join(', ')} price to be declared. We'll update you with the actual price once your order is picked up, and your final bill will follow automatically.
              </p>
            )}
            <div className="mt-4 text-sm text-slate-600 space-y-1">
              <div><LocationIcon size={13} className="mr-1" /><b>Pickup:</b> {shortAddress(order.addresses.pickup.text)}</div>
              <div><DeliveryIcon size={13} className="mr-1" /><b>Delivery:</b> {shortAddress(order.addresses.delivery.text)}</div>
              <div><DateIcon size={13} className="mr-1" /><b>Requested delivery date:</b> {order.deliveryDate}</div>
              {order.notes && <div><NotesIcon size={13} className="mr-1" /><b>Notes:</b> {order.notes}</div>}
            </div>

            {/* Optional — only appears if our delivery partner attached one. */}
            {order.photos?.length > 0 && (
              <div className="mt-4 pt-4 border-t">
                <div className="text-sm text-slate-600 mb-2"><PhotoIcon size={14} className="mr-1" /> Our delivery partner attached a photo note for this order.</div>
                <div className="flex flex-wrap gap-2">
                  {order.photos.map((p, i) => (
                    <a key={i} href={p.url} target="_blank" rel="noreferrer">
                      <img src={p.url} alt="Photo note from delivery partner" className="w-20 h-20 object-cover rounded-lg border border-slate-200" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {order.signature && (
              <div className="mt-4 pt-4 border-t">
                <div className="text-sm text-slate-600 mb-2"><SignatureIcon size={14} className="mr-1" /> Signed for at delivery</div>
                <a href={order.signature.url} target="_blank" rel="noreferrer">
                  <img src={order.signature.url} alt="Your signature at delivery" className="h-16 bg-white rounded-lg border border-slate-200" />
                </a>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link to={`/invoice/${order.id}`} className="btn-outline">View / Print Bill</Link>
            </div>
            <CancelOrderControl order={order} setOrder={setOrder} className="mt-3 max-w-xs" />
          </div>
        </motion.div>
      )}
    </div>
  );
}
