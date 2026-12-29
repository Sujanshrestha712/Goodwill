import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { npr } from '../api.js';
import { useCart } from '../context/CartContext.jsx';
import { QuickServiceIcon, CheckIcon } from './Icons.jsx';

function QuickItemCard({ item }) {
  const { addOrPromptSwitch } = useCart();
  const [added, setAdded] = useState(false);
  const addedTimer = useRef(null);
  useEffect(() => () => clearTimeout(addedTimer.current), []);

  function handleAdd() {
    if (!addOrPromptSwitch(item, 1)) return;
    setAdded(true);
    clearTimeout(addedTimer.current);
    addedTimer.current = setTimeout(() => setAdded(false), 1200);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      whileHover={{ y: -4 }}
      className="relative rounded-2xl overflow-hidden bg-gradient-to-br from-brand-900 via-brand-950 to-black border border-accent-500/40 shadow-glow"
    >
      <span className="absolute top-2 right-2 z-10 flex items-center gap-1 rounded-full bg-accent-500 text-white text-[10px] font-extrabold px-2 py-1 animate-pulse-ring">
        <QuickServiceIcon size={11} className="animate-bolt-shake fill-current" /> 24H
      </span>
      <div className="relative h-28 overflow-hidden">
        <img
          src={item.image || 'https://images.unsplash.com/photo-1489274495757-95c7c837b101?w=400'}
          alt={item.name}
          loading="lazy"
          className="w-full h-full object-cover opacity-85 hover:opacity-100 hover:scale-110 transition-all duration-500"
          onError={(e) => { e.currentTarget.src = 'https://images.unsplash.com/photo-1489274495757-95c7c837b101?w=400'; }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-950 via-transparent to-transparent" />
      </div>
      <div className="p-3">
        <h4 className="font-bold text-white text-sm leading-tight">{item.name}</h4>
        <div className="mt-2 flex items-center justify-between">
          <span className="text-accent-400 font-extrabold text-sm">{npr(item.priceNPR)}</span>
          <button
            onClick={handleAdd}
            className={`text-xs font-bold px-3 py-1.5 rounded-full transition ${
              added ? 'bg-green-500 text-white' : 'bg-accent-500 hover:bg-accent-400 text-white'
            }`}
          >
            {added ? <span className="inline-flex items-center gap-1"><CheckIcon size={12} /> Added</span> : '+ Add'}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// Visually distinct promo section for 24hr-turnaround items — energetic
// "flash" theme, but still built from the brand's own dark-blue/dark-orange
// palette rather than a clashing new color scheme. Renders nothing if the
// admin hasn't flagged any catalog items as Quick Service eligible.
export default function QuickServiceSection({ items }) {
  const quickItems = items.filter((i) => i.quickService);
  if (quickItems.length === 0) return null;

  return (
    <section className="relative my-12 rounded-3xl overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-accent-900 p-6 sm:p-10">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.08] animate-speed-lines"
        style={{
          backgroundImage: 'repeating-linear-gradient(100deg, transparent, transparent 16px, white 16px, white 18px)',
          backgroundSize: '160px 100%',
        }}
      />
      <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 bg-accent-500/30 rounded-full blur-3xl animate-glow" />
      <div className="pointer-events-none absolute -bottom-24 -left-16 w-72 h-72 bg-brand-400/20 rounded-full blur-3xl animate-glow" />

      <div className="relative">
        <div className="flex items-center gap-3 mb-2">
          <QuickServiceIcon size={44} strokeWidth={1.5} className="animate-bolt-shake text-accent-400" />
          <div>
            <h2 className="text-2xl sm:text-3xl font-display font-extrabold text-white tracking-tight">Quick Service</h2>
            <p className="text-accent-300 text-xs sm:text-sm font-bold uppercase tracking-widest animate-flash">24-Hour Turnaround</p>
          </div>
        </div>
        <p className="text-brand-100 max-w-xl mb-6 text-sm sm:text-base">
          Need it fast? Get these items back within <b className="text-white">24 hours from pickup</b> — everything else about
          booking stays exactly the same: pick your items, book, and we handle the rest.
        </p>

        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {quickItems.map((item) => (
            <QuickItemCard key={item.id} item={item} />
          ))}
        </div>

        <p className="mt-6 text-xs text-brand-300/80">
          <QuickServiceIcon size={12} /> Quick Service (24-hour turnaround) is available only for the items shown above. Everything else in our catalog
          follows our normal turnaround time.
        </p>
      </div>
    </section>
  );
}
