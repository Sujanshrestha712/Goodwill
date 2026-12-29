import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from '../context/CartContext.jsx';
import { CartIcon, QuickServiceIcon, WarningIcon, CelebrateIcon, DeliveryIcon } from '../components/Icons.jsx';
import { npr } from '../api.js';
import QtyStepper from '../components/QtyStepper.jsx';

// The CART half of the "Your Orders" page (see YourOrders.jsx) — what you have
// not ordered yet, next to a Bookings tab holding what you have. This renders
// the panel only; the heading, tabs and document title belong to the shell.
export default function CartPanel() {
  const { items, setQty, remove, subtotal, freeDelivery, grandTotal, count, FREE_DELIVERY_MIN, cartType, hasPending } = useCart();
  const navigate = useNavigate();
  // Defensive only — normal add-to-cart already refuses to mix these, this
  // just catches a stale cart saved before that existed.
  const isMixed = items.some((i) => i.quickService) && items.some((i) => !i.quickService);

  if (count === 0) {
    return (
      <div className="card p-10 text-center">
        <CartIcon size={56} strokeWidth={1.2} className="mx-auto animate-float text-slate-300" />
        <h2 className="mt-3 text-xl font-extrabold">Your cart is <span className="text-gradient">empty</span></h2>
        <p className="mt-1 text-slate-500 text-sm">Add some items to get started.</p>
        <Link to="/services" className="btn-primary mt-5">Browse Services →</Link>
      </div>
    );
  }

  return (
    <div>
      {!isMixed && cartType === 'quick' && (
        <div className="mb-5">
          <span className="badge bg-gradient-to-r from-accent-500 to-accent-600 text-white font-bold inline-flex items-center gap-1"><QuickServiceIcon size={12} className="fill-current" /> Quick Service order</span>
        </div>
      )}

      {isMixed && (
        <div className="mb-6 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">
          <WarningIcon size={14} /> This cart has both Quick Service and normal-turnaround items, which can't be ordered
          together. Remove one group below (the lightning badge marks Quick Service items) before checking out.
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-3">
          <AnimatePresence>
            {items.map((i) => (
              <motion.div
                key={i.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -50 }}
                className="card p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 transition hover:border-brand-200 hover:shadow-sm"
              >
                {/* Below sm: two stacked rows (photo+name, then qty+price) — a
                    single sm:flex-row of 5 fixed-width pieces doesn't fit a
                    phone screen. sm:contents drops these grouping divs from
                    layout at sm+, so desktop gets the exact original flat
                    row of 5 gap-4-spaced siblings, unchanged. */}
                <div className="flex items-center gap-4 sm:contents">
                  <img src={i.image} alt={i.name} className="w-16 h-16 rounded-xl object-cover bg-slate-100 shrink-0"
                    onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                  <div className="flex-1">
                    <div className="font-semibold text-slate-800">
                      {i.quickService && <QuickServiceIcon size={13} className="mr-1 text-accent-500 fill-current" />}
                      {i.name}
                    </div>
                    {i.priceType === 'range' ? (
                      <div className="text-sm text-slate-500">{npr(i.priceMin)}–{npr(i.priceMax)} / {i.unit} <span className="text-xs text-accent-600">· priced at delivery</span></div>
                    ) : (
                      <div className="text-sm text-slate-500">{npr(i.priceNPR)} / {i.unit}</div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between sm:contents">
                  <QtyStepper qty={i.qty} onDecrement={() => setQty(i.id, i.qty - 1)} onIncrement={() => setQty(i.id, i.qty + 1)} />
                  <div className="flex items-center gap-4">
                    <div className="w-24 text-right font-bold text-slate-800">
                      {i.priceType === 'range' ? <span className="text-sm font-medium text-slate-500">TBD</span> : npr(i.priceNPR * i.qty)}
                    </div>
                    <button onClick={() => remove(i.id)} className="text-slate-300 hover:text-red-500 p-1" aria-label="Remove">
                      <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" /></svg>
                    </button>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          <Link to="/services" className="inline-block mt-2 text-brand-700 font-medium hover:underline">← Add more items</Link>
        </div>

        <div className="card p-6 h-fit sticky top-20">
          <h2 className="font-bold text-lg mb-4">Order Summary</h2>

          {freeDelivery ? (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
              className="mb-4 flex items-center gap-2 rounded-xl bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 px-3 py-2.5 text-sm font-semibold text-green-700">
              <CelebrateIcon size={18} /> You've unlocked FREE delivery!
            </motion.div>
          ) : (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
              className="mb-4 flex items-center gap-2 rounded-xl bg-gradient-to-r from-accent-50 to-orange-50 border border-accent-200 px-3 py-2.5 text-sm font-medium text-accent-700">
              <DeliveryIcon size={18} /> You're {npr(FREE_DELIVERY_MIN - subtotal)} away from FREE delivery — keep shopping!
            </motion.div>
          )}

          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">{hasPending ? 'Estimated subtotal' : 'Subtotal'} ({count} items)</span><span className="font-medium">{npr(subtotal)}</span></div>
            <div className="flex justify-between">
              <span className="text-slate-500">Delivery Fee</span>
              <span className="font-medium">{freeDelivery ? <span className="text-green-600">FREE</span> : <span className="text-slate-500 italic">Calculated at checkout</span>}</span>
            </div>
            <div className="border-t pt-3 flex justify-between text-lg font-extrabold">
              <span>{hasPending ? 'Estimated Total' : 'Total'}</span><span className="text-accent-600">{npr(grandTotal)}{!freeDelivery && <span className="text-sm text-slate-400 font-medium"> + delivery</span>}</span>
            </div>
            {hasPending && (
              <p className="text-xs text-accent-600 bg-accent-50 rounded-lg px-3 py-2 mt-1">
                <WarningIcon size={13} /> Some items are priced at delivery based on their condition. The exact total is confirmed then, and that item is paid in cash at delivery.
              </p>
            )}
          </div>
          <button onClick={() => navigate('/checkout')} disabled={isMixed} className="btn-primary w-full mt-6">
            {isMixed ? 'Fix cart to continue' : 'Proceed to Checkout →'}
          </button>
          <p className="text-xs text-slate-400 text-center mt-3">Secure checkout · Phone OTP verified</p>
        </div>
      </div>
    </div>
  );
}
