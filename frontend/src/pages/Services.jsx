import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import api, { npr } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { CheckIcon, CelebrateIcon, QuickServiceIcon, CartIcon } from '../components/Icons.jsx';
import QuickServiceSection from '../components/QuickServiceSection.jsx';
import QtyStepper from '../components/QtyStepper.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

function ItemCard({ item }) {
  const { items, addOrPromptSwitch, setQty: setCartQty } = useCart();
  // Once this item is actually in the cart, the stepper controls that cart
  // line directly (same as Cart.jsx's own stepper) — no separate "Add to
  // Cart" click needed, and so nothing pending to silently lose by
  // navigating away (e.g. tapping the sticky cart bar below mid-selection,
  // which used to discard whatever the stepper was showing).
  const cartQty = items.find((i) => i.id === item.id)?.qty ?? 0;
  const inCart = cartQty > 0;

  const [localQty, setLocalQty] = useState(1);
  const [added, setAdded] = useState(false);
  const addedTimer = useRef(null);
  useEffect(() => () => clearTimeout(addedTimer.current), []);

  function handleAdd() {
    if (!addOrPromptSwitch(item, localQty)) return;
    setAdded(true);
    clearTimeout(addedTimer.current);
    addedTimer.current = setTimeout(() => setAdded(false), 1200);
  }

  return (
    <motion.div layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden group flex flex-col">
      <div className="relative h-40 overflow-hidden bg-slate-100">
        <img
          src={item.image || 'https://images.unsplash.com/photo-1489274495757-95c7c837b101?w=400'}
          alt={item.name}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          onError={(e) => { e.currentTarget.src = 'https://images.unsplash.com/photo-1489274495757-95c7c837b101?w=400'; }}
        />
        <span className="absolute top-2 left-2 badge bg-white/90 text-brand-700">{item.category}</span>
      </div>
      <div className="p-4 flex flex-col flex-1">
        <h3 className="font-bold text-slate-800">{item.name}</h3>
        {item.priceType === 'range' ? (
          <>
            <div className="mt-1 text-accent-600 font-extrabold text-lg">{npr(item.priceMin)}–{npr(item.priceMax)}<span className="text-xs font-medium text-slate-400">/{item.unit}</span></div>
            <p className="text-xs text-slate-400">Exact price set at delivery, based on the item's condition</p>
          </>
        ) : (
          <div className="mt-1 text-accent-600 font-extrabold text-lg">{npr(item.priceNPR)}<span className="text-xs font-medium text-slate-400">/{item.unit}</span></div>
        )}
        <div className="mt-auto pt-4 flex flex-col sm:flex-row sm:items-center gap-2">
          {inCart ? (
            <>
              <QtyStepper qty={cartQty} onDecrement={() => setCartQty(item.id, cartQty - 1)} onIncrement={() => setCartQty(item.id, cartQty + 1)} className="self-start sm:self-auto" />
              <span className="w-full sm:flex-1 text-center text-sm font-semibold text-green-600 inline-flex items-center justify-center gap-1"><CheckIcon size={13} /> In your cart</span>
            </>
          ) : (
            <>
              <QtyStepper qty={localQty} onDecrement={() => setLocalQty((q) => Math.max(1, q - 1))} onIncrement={() => setLocalQty((q) => q + 1)} className="self-start sm:self-auto" />
              <button onClick={handleAdd} className={`w-full sm:flex-1 btn !py-2 !px-2 sm:!px-6 text-sm whitespace-nowrap ${added ? 'bg-green-500 text-white' : 'bg-brand-700 text-white hover:bg-brand-800'}`}>
                {added ? <span className="inline-flex items-center gap-1"><CheckIcon size={13} /> Added</span> : 'Add to Cart'}
              </button>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export default function Services() {
  useDocumentTitle('Services');
  const { count, grandTotal } = useCart();
  const location = useLocation();
  const discountApplied = location.state?.discountApplied;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [active, setActive] = useState('All');

  useEffect(() => {
    api.getItems().then(setItems).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, []);

  const QUICK_SERVICE = 'Quick Service';
  const hasQuickService = useMemo(() => items.some((i) => i.quickService), [items]);
  // Quick Service items never appear in the normal browsing grid — they have no
  // badge there, so mixing them in made it easy to add one by accident and hit
  // the mixed-cart block with no idea why. They only show inside the dedicated
  // Quick Service section below.
  const normalItems = useMemo(() => items.filter((i) => !i.quickService), [items]);
  const categories = useMemo(() => ['All', ...new Set(normalItems.map((i) => i.category))], [normalItems]);
  const filtered = active === 'All' ? normalItems : normalItems.filter((i) => i.category === active);

  return (
    <div className="section pt-8 pb-12">
      {discountApplied > 0 && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
          className="mb-6 max-w-md mx-auto flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-50 to-accent-50 border border-brand-200 px-4 py-3 text-sm font-semibold text-brand-700">
          <CelebrateIcon size={15} /> {npr(discountApplied)} discount ready — add items and it'll apply automatically at checkout!
        </motion.div>
      )}
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="text-4xl font-extrabold">Services & <span className="text-gradient">Booking</span></h1>
        <p className="mt-3 text-slate-600">Choose your items, set quantity and add to cart.</p>
      </div>

      {/* Quick Service (its own dedicated button, unchanged) + a dropdown for
          the regular categories — a row of 17+ category chips stopped being
          usable once the full price list was added. */}
      <div className="mt-8 flex flex-wrap gap-3 items-center justify-center">
        {hasQuickService && (
          <button
            onClick={() => setActive(QUICK_SERVICE)}
            className={`whitespace-nowrap px-4 py-2 rounded-full text-sm font-bold transition flex items-center gap-1 ${
              active === QUICK_SERVICE
                ? 'bg-gradient-to-r from-accent-500 to-accent-600 text-white shadow-glow'
                : 'bg-gradient-to-r from-accent-50 to-orange-50 text-accent-700 border border-accent-300 hover:border-accent-500 animate-pulse-ring'
            }`}
          >
            <QuickServiceIcon size={14} className={`fill-current ${active === QUICK_SERVICE ? 'animate-bolt-shake' : ''}`} /> Quick Service
          </button>
        )}
        <select
          value={active === QUICK_SERVICE ? 'All' : active}
          onChange={(e) => setActive(e.target.value)}
          className="input w-auto max-w-[240px] font-medium text-slate-700"
        >
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {loading && <div className="text-center py-20 text-slate-400">Loading catalog…</div>}
      {error && <div className="text-center py-20 text-red-500">Could not load items: {error}</div>}

      {!loading && active === QUICK_SERVICE ? (
        <QuickServiceSection items={items} />
      ) : (
        <motion.div layout className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <AnimatePresence>
            {filtered.map((item) => <ItemCard key={item.id} item={item} />)}
          </AnimatePresence>
        </motion.div>
      )}

      {/* Sticky cart bar */}
      <AnimatePresence>
        {count > 0 && (
          <motion.div
            initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }}
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-md"
          >
            <Link to="/cart" className="flex items-center justify-between bg-gradient-to-r from-brand-700 to-brand-900 text-white rounded-2xl px-5 py-4 shadow-2xl hover:brightness-110 transition">
              <span className="font-semibold inline-flex items-center gap-1.5"><CartIcon size={16} /> {count} item{count > 1 ? 's' : ''} · {npr(grandTotal)}</span>
              <span className="btn-primary !py-2 !px-4 text-sm">View Cart →</span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
