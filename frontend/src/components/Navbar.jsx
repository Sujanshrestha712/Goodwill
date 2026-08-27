import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from '../context/CartContext.jsx';

const links = [
  { to: '/', label: 'Home' },
  { to: '/services', label: 'Services & Booking' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
  { to: '/track', label: 'Track Order' },
];

export default function Navbar() {
  const { count } = useCart();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 glass border-b border-slate-200/60">
      <nav className="section flex items-center justify-between h-16">
        <Link to="/" className="flex items-center gap-2.5 group min-w-0">
          <span className="grid place-items-center w-10 h-10 rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-white font-display font-extrabold shadow-glow-blue group-hover:scale-105 transition-transform shrink-0">
            G
          </span>
          <span className="leading-tight min-w-0">
            <span className="block font-display font-extrabold text-lg -mb-0.5 truncate">
              <span className="text-brand-800">Goodwill</span>{' '}
              <span className="text-accent-600">Drycleaners</span>
            </span>
            <span className="block text-[10px] font-medium tracking-wide text-slate-500 truncate">
              Enhancing your style everyday
            </span>
          </span>
        </Link>

        <div className="hidden md:flex items-center gap-1">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === '/'}
              className={({ isActive }) =>
                `relative px-3 py-2 rounded-lg text-sm font-medium transition ${
                  isActive ? 'text-brand-700' : 'text-slate-600 hover:text-brand-700'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {l.label}
                  {isActive && (
                    <motion.span
                      layoutId="nav-underline"
                      className="absolute left-2 right-2 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-brand-600 to-accent-500"
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Link
            to={localStorage.getItem('gw_member_token') ? '/membership/dashboard' : '/membership/login'}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm font-medium text-brand-700 hover:bg-brand-50 transition"
            title="Membership"
          >
            🎖️ Member
          </Link>
          <Link to="/cart" className="relative p-2 rounded-lg hover:bg-slate-100 transition" aria-label="Cart">
            <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-700">
              <path d="M3 3h2l2.4 12.3a2 2 0 002 1.7h9.7a2 2 0 002-1.6L23 6H6" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="9" cy="21" r="1.5" /><circle cx="20" cy="21" r="1.5" />
            </svg>
            <AnimatePresence>
              {count > 0 && (
                <motion.span
                  initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
                  className="absolute -top-0.5 -right-0.5 bg-gradient-to-br from-accent-400 to-accent-600 text-white text-[10px] font-bold rounded-full w-5 h-5 grid place-items-center shadow"
                >
                  {count}
                </motion.span>
              )}
            </AnimatePresence>
          </Link>
          <Link to="/services" className="hidden sm:inline-flex btn-primary !py-2 !px-5 text-sm">
            Book Now
          </Link>
          <button className="md:hidden p-2" onClick={() => setOpen((o) => !o)} aria-label="Menu">
            <svg width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 7h18M4 13h18M4 19h18" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="md:hidden overflow-hidden border-t border-slate-100 bg-white"
          >
            <div className="section py-2 flex flex-col">
              {links.map((l) => (
                <NavLink
                  key={l.to} to={l.to} onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `px-3 py-3 rounded-lg text-sm font-medium ${isActive ? 'text-brand-700 bg-brand-50' : 'text-slate-700'}`
                  }
                  end={l.to === '/'}
                >
                  {l.label}
                </NavLink>
              ))}
              <Link
                to={localStorage.getItem('gw_member_token') ? '/membership/dashboard' : '/membership/login'}
                onClick={() => setOpen(false)}
                className="px-3 py-3 rounded-lg text-sm font-medium text-slate-700"
              >
                🎖️ Membership
              </Link>
              <Link to="/services" onClick={() => setOpen(false)} className="btn-primary mt-2 mb-1 text-sm">Book Now →</Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
