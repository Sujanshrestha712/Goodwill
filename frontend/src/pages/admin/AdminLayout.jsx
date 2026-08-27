import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';

const nav = [
  { to: '/admin', label: 'Dashboard', icon: '📊', end: true },
  { to: '/admin/orders', label: 'Orders', icon: '📦' },
  { to: '/admin/cancelled', label: 'Cancelled Orders', icon: '❌' },
  { to: '/admin/map', label: 'Route Map', icon: '🗺️' },
  { to: '/admin/items', label: 'Catalog', icon: '🧺' },
  { to: '/admin/customers', label: 'Customers', icon: '👥' },
  { to: '/admin/inquiries', label: 'Inquiries', icon: '📨' },
  { to: '/admin/payment-qr', label: 'Payment Methods', icon: '💳' },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  let admin = {};
  try { admin = JSON.parse(localStorage.getItem('gw_admin_user')) || {}; } catch { admin = {}; }

  // Mobile sidebar is a real modal overlay — move focus into it on open, and
  // let Escape close it like any other dialog.
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    function onKeyDown(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  function logout() {
    localStorage.removeItem('gw_admin_token');
    localStorage.removeItem('gw_admin_user');
    navigate('/admin/login');
  }

  const Sidebar = (
    <aside className="w-60 bg-brand-900 text-brand-100 flex flex-col shrink-0">
      <div className="p-5 flex items-center gap-2 font-extrabold text-lg text-white border-b border-white/10">
        <span className="grid place-items-center w-8 h-8 rounded-lg bg-accent-500">G</span> Goodwill
      </div>
      <nav className="flex-1 p-3 space-y-1">
        {nav.map((n) => (
          <NavLink
            key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                isActive ? 'bg-white/15 text-white' : 'text-brand-200 hover:bg-white/10'
              }`
            }
          >
            <span>{n.icon}</span> {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t border-white/10">
        <div className="text-xs text-brand-300 px-3 mb-2">Signed in as <b>{admin.username}</b></div>
        <button onClick={logout} className="w-full text-left px-3 py-2.5 rounded-xl text-sm text-brand-200 hover:bg-white/10">↩ Logout</button>
        <Link to="/" className="block px-3 py-2 text-xs text-brand-400 hover:text-white">← Back to website</Link>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen flex bg-slate-100">
      <div className="hidden md:flex">{Sidebar}</div>
      {open && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div className="bg-black/40 flex-1" onClick={() => setOpen(false)} />
          <div ref={panelRef} tabIndex={-1} className="absolute left-0 top-0 bottom-0 flex">{Sidebar}</div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden bg-white border-b p-3 flex items-center gap-3">
          <button onClick={() => setOpen(true)} aria-label="Open navigation menu" className="p-2"><svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h18M4 13h18M4 19h18" strokeLinecap="round" /></svg></button>
          <span className="font-bold">Goodwill Admin</span>
        </header>
        <main className="flex-1 p-4 sm:p-6 overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
