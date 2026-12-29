import { useEffect, useState } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import api, { npr, shortAddress } from '../api.js';
import {
  PhoneIcon, MailIcon, LocationIcon,
  CelebrateIcon, HeartIcon, ErrorIcon, MemberIcon, WarningIcon, PrintIcon,
} from '../components/Icons.jsx';
import CancelOrderControl from '../components/CancelOrderControl.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

export default function Invoice() {
  const { id } = useParams();
  const location = useLocation();
  const justPlaced = location.state?.justPlaced;
  const [order, setOrder] = useState(null);
  useDocumentTitle(order ? `Invoice ${order.billNo}` : 'Invoice');
  const [error, setError] = useState('');

  useEffect(() => {
    api.trackOrder(id).then(setOrder).catch((e) => setError(e.message));
  }, [id]);

  if (error) return <div className="section py-20 text-center text-red-500">{error}</div>;
  if (!order) return <div className="section py-20 text-center text-slate-400">Loading bill…</div>;

  return (
    <div className="section pt-8 pb-12 max-w-2xl">
      {justPlaced && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
          className="no-print mb-6 rounded-2xl bg-green-50 border border-green-200 p-6 text-center">
          <CelebrateIcon size={48} strokeWidth={1.4} className="mx-auto animate-float text-green-600" />
          <h2 className="mt-2 text-xl font-extrabold text-green-800">Order placed successfully!</h2>
          <p className="text-green-700 mt-1">Save your Order ID to track your order: <b>{order.id}</b></p>
          <p className="mt-2 font-display italic text-sm text-accent-600">Enhancing your style everyday. <HeartIcon size={13} className="fill-current" /></p>
          <div className="mt-4 flex gap-2 justify-center">
            <Link to={`/track?order=${order.id}`} className="btn-blue !py-2 text-sm">Track Order</Link>
            <Link to="/my-bookings" className="btn-ghost !py-2 text-sm">My Bookings</Link>
          </div>
        </motion.div>
      )}

      <div className="card p-8 print:shadow-none overflow-hidden" id="bill">
        <div className={`-mx-8 -mt-8 mb-6 h-1.5 ${order.status === 'Cancelled' ? 'bg-red-500' : 'bg-gradient-to-r from-brand-600 via-accent-500 to-brand-600'}`} />

        {order.status === 'Cancelled' && (
          <div className="mb-6 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-center font-semibold">
            <ErrorIcon size={16} className="mr-1" /> This order was cancelled.{order.cancelReason && <span className="block mt-1 text-sm font-normal">Reason: {order.cancelReason}</span>}
          </div>
        )}
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5 border-b pb-5">
          <div>
            <div className="flex items-center gap-2 font-extrabold text-2xl">
              <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-white shrink-0">G</span>
              <span><span className="text-brand-700">Goodwill</span> <span className="text-accent-500">Drycleaners</span></span>
            </div>
            <div className="mt-3 text-xs text-slate-500 space-y-1 leading-relaxed">
              <div className="flex items-start gap-1.5"><LocationIcon className="w-3.5 h-3.5 shrink-0 mt-0.5" /> Pepsicola-32, Football Ground, Kathmandu, Nepal</div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                <span className="flex items-center gap-1.5"><PhoneIcon className="w-3.5 h-3.5 shrink-0" /> +977 9849249494</span>
                <span className="flex items-center gap-1.5"><MailIcon className="w-3.5 h-3.5 shrink-0" /> shrestha712sujan@gmail.com</span>
              </div>
              <div className="font-semibold text-slate-600">PAN No: 124789344</div>
            </div>
          </div>
          <div className="sm:text-right shrink-0">
            <div className="text-lg font-bold tracking-wide text-brand-800">INVOICE</div>
            <div className="text-sm text-slate-500 font-mono">{order.billNo}</div>
            <div className="text-xs text-slate-400 mt-1">{new Date(order.createdAt).toLocaleString()}</div>
          </div>
        </div>

        {/* Parties */}
        <div className="grid sm:grid-cols-2 gap-4 py-5 text-sm">
          <div>
            <div className="text-slate-400 font-semibold uppercase text-xs mb-1">Billed To</div>
            <div className="font-semibold">{order.customer.name}</div>
            <div className="text-slate-600">{order.customer.phone}</div>
            {order.customer.email && <div className="text-slate-600">{order.customer.email}</div>}
          </div>
          <div className="sm:text-right">
            <div className="text-slate-400 font-semibold uppercase text-xs mb-1">Order ID</div>
            <div className="font-mono font-semibold">{order.id}</div>
            <div className="text-slate-600 mt-1">Payment: {order.payment.method.toUpperCase()} ({order.payment.status})</div>
            {order.payment.channel && (
              <div className="text-slate-600">{order.totals.depositPercent}% deposit via {order.payment.channel.toUpperCase()}</div>
            )}
          </div>
        </div>

        {/* Items table */}
        <table className="w-full text-sm border-t">
          <thead>
            <tr className="text-left text-slate-400 uppercase text-xs">
              <th className="py-2">Item</th><th className="py-2 text-center">Qty</th>
              <th className="py-2 text-right">Rate</th><th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {order.items.map((i) => {
              const pending = i.priceType === 'range' && i.finalPriceNPR == null;
              const rate = i.priceType === 'range' ? (i.finalPriceNPR ?? null) : i.priceNPR;
              return (
                <tr key={i.id}>
                  <td className="py-2">{i.name}</td>
                  <td className="py-2 text-center">{i.qty}</td>
                  <td className="py-2 text-right">{pending ? <span className="text-xs text-accent-600">To be declared</span> : npr(rate)}</td>
                  <td className="py-2 text-right font-medium">{pending ? <span className="text-xs text-accent-600">To be declared</span> : npr(rate * i.qty)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Totals — no combined "Total" figure while an item's price is still
            undetermined, so nothing here could be mistaken for the final bill. */}
        <div className="mt-4 ml-auto w-full sm:w-64 text-sm space-y-1">
          <div className="flex justify-between"><span className="text-slate-500">{order.totals.hasPending ? 'Confirmed subtotal' : 'Subtotal'}</span><span>{npr(order.totals.confirmedSubtotal ?? order.totals.subtotal)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Delivery</span><span>{order.totals.deliveryFee === 0 ? 'FREE' : npr(order.totals.deliveryFee)}</span></div>
          {!order.totals.hasPending && (
            <div className="flex justify-between font-extrabold text-base border-t pt-2 mt-1"><span>Total</span><span className="text-accent-600">{npr(order.totals.grandTotal)}</span></div>
          )}
          {order.totals.amountDueNow > 0 ? (
            <>
              <div className={`flex justify-between text-brand-700 font-semibold${order.totals.hasPending ? ' border-t pt-2 mt-1' : ''}`}><span>Paid now ({order.totals.depositPercent}%)</span><span>{npr(order.totals.amountDueNow)}</span></div>
              {!order.totals.hasPending && order.totals.amountDueAtDelivery > 0 && (
                <div className="flex justify-between"><span className="text-slate-500">Due at delivery</span><span>{npr(order.totals.amountDueAtDelivery)}</span></div>
              )}
            </>
          ) : order.totals.amountDueAtDelivery > 0 ? (
            // No deposit was taken: don't print a "Paid now (0%) Rs 0" line,
            // say what the customer actually owes at the door.
            <div className={`flex justify-between text-brand-700 font-semibold${order.totals.hasPending ? ' border-t pt-2 mt-1' : ''}`}><span>Due at delivery (cash)</span><span>{npr(order.totals.amountDueAtDelivery)}</span></div>
          ) : null}
          {order.membershipId && (
            <div className="flex justify-between text-xs text-brand-600 pt-1">
              <span><MemberIcon size={12} className="mr-1" />{order.membershipId}</span><span>+{order.pointsEarned} Goodwill Points earned</span>
            </div>
          )}
        </div>
        {order.totals.hasPending && (
          <div className="mt-3 rounded-lg bg-accent-50 border border-accent-200 text-accent-700 px-3 py-2.5 text-xs">
            <WarningIcon size={13} /> {order.items.filter((i) => i.priceType === 'range' && i.finalPriceNPR == null).map((i) => i.name).join(', ')} price to be declared. We'll update you with the actual price once your order is picked up, and your final bill will follow automatically.
          </div>
        )}

        {/* Logistics */}
        <div className="mt-6 pt-4 border-t text-xs text-slate-600 space-y-1">
          <div><b>Pickup:</b> {shortAddress(order.addresses.pickup.text)}</div>
          <div><b>Delivery:</b> {shortAddress(order.addresses.delivery.text)}</div>
          <div><b>Preferred pickup:</b> {order.pickup.date} at {order.pickup.time}</div>
          <div><b>Requested delivery date:</b> {order.deliveryDate}</div>
          {order.notes && <div><b>Notes:</b> {order.notes}</div>}
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">Thank you for choosing Goodwill Drycleaners</p>
      </div>

      <div className="no-print mt-6 flex gap-3 justify-center flex-wrap items-center">
        <button onClick={() => window.print()} className="btn-primary inline-flex items-center gap-2"><PrintIcon size={16} /> Print / Download Bill</button>
        <Link to="/services" className="btn-outline">Place Another Order</Link>
        <CancelOrderControl order={order} setOrder={setOrder} className="no-print" />
      </div>
    </div>
  );
}
