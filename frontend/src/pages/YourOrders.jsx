import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from '../context/CartContext.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { loadOrders } from '../orderHistory.js';
import CartPanel from './Cart.jsx';
import BookingsPanel from './MyBookings.jsx';
import { CartIcon, PackageIcon } from '../components/Icons.jsx';

// The cart and the booking history were two nav entries answering one
// question — "where are my things?" — one for what you have not ordered yet,
// one for what you have. They are two stages of the same thing, so they share
// a page and the cart icon in the header is the single door to it.
//
// Both /cart and /my-bookings still resolve here, each opening its own tab, so
// every existing link keeps working: the sticky bar on Services, the
// confirmation page, the footer, and anything a customer bookmarked.
const TABS = [
  { id: 'cart', label: 'Cart', path: '/cart', Icon: CartIcon },
  { id: 'bookings', label: 'Bookings', path: '/my-bookings', Icon: PackageIcon },
];

export default function YourOrders() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { count } = useCart();

  // The URL decides the tab, so Back and Forward step between them and a
  // shared link opens the half it names.
  const fromPath = pathname.startsWith('/my-bookings') ? 'bookings' : 'cart';
  const [tab, setTab] = useState(fromPath);
  useEffect(() => { setTab(fromPath); }, [fromPath]);

  const [bookingCount, setBookingCount] = useState(() => loadOrders().length);
  const onCount = useCallback((n) => setBookingCount(n), []);

  // Land on the half that actually has something. Someone who taps the cart
  // icon with an empty cart almost certainly wants the orders they already
  // placed, not an empty box — but only redirect away from a bare /cart, never
  // off a URL that asked for a tab by name.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (settled) return;
    setSettled(true);
    if (pathname === '/cart' && count === 0 && bookingCount > 0) {
      navigate('/my-bookings', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, bookingCount]);

  useDocumentTitle(tab === 'cart' ? 'Your Cart' : 'My Bookings');

  const badge = { cart: count, bookings: bookingCount };

  return (
    <div className="section pt-8 pb-16 max-w-5xl">
      <h1 className="text-3xl md:text-4xl font-extrabold mb-5">Your <span className="text-gradient">Orders</span></h1>

      <div role="tablist" aria-label="Your orders" className="flex gap-1 mb-7 border-b border-slate-200">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={active}
              onClick={() => navigate(t.path)}
              className={`relative flex items-center gap-2 px-4 py-2.5 text-sm font-semibold transition ${
                active ? 'text-brand-800' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <t.Icon size={16} />
              {t.label}
              {badge[t.id] > 0 && (
                <span className={`rounded-full px-1.5 min-w-[1.25rem] text-[11px] font-bold ${
                  active ? 'bg-brand-700 text-white' : 'bg-slate-200 text-slate-500'
                }`}>
                  {badge[t.id]}
                </span>
              )}
              {active && (
                <motion.span
                  layoutId="orders-tab-underline"
                  className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-gradient-to-r from-brand-600 to-accent-500"
                />
              )}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
        >
          {tab === 'cart' ? <CartPanel /> : <BookingsPanel onCount={onCount} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
