import { useEffect, useRef, useState } from 'react';
import api, { npr } from '../../api.js';
import StatusBadge from '../../components/StatusBadge.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

function ScoreBar({ score }) {
  const color = score >= 70 ? 'bg-green-500' : score >= 40 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${score}%` }} /></div>
      <span className="text-xs font-semibold">{score}</span>
    </div>
  );
}

export default function Customers() {
  useDocumentTitle('Admin · Customers');
  const [customers, setCustomers] = useState([]);
  const [detail, setDetail] = useState(null);
  const panelRef = useRef(null);

  async function load() {
    setCustomers(await api.customers());
  }
  useEffect(() => { load(); }, []);

  // Detail drawer is a real modal — move focus into it on open, Escape closes it.
  useEffect(() => {
    if (!detail) return;
    panelRef.current?.focus();
    function onKeyDown(e) {
      if (e.key === 'Escape') setDetail(null);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [detail]);

  async function openDetail(phone) {
    setDetail(await api.customerDetail(phone));
  }
  async function toggleBlock(phone, blocked) {
    await api.blockCustomer(phone, blocked);
    await load();
    if (detail) await openDetail(phone);
  }

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-1">Customers</h1>
      <p className="text-slate-500 mb-5">Reliability scores drop when COD orders are cancelled. Block numbers with repeat no-shows.</p>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-brand-50 text-brand-700 text-left">
            <tr><th className="p-3">Customer</th><th className="p-3">Orders</th><th className="p-3">No-shows</th><th className="p-3">Reliability</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y">
            {customers.map((c) => (
              <tr key={c.phone} className="hover:bg-slate-50">
                <td className="p-3"><div className="font-medium">{c.name}</div><div className="text-xs text-slate-400">{c.phone}</div></td>
                <td className="p-3">{c.orders}</td>
                <td className="p-3">{c.noShowCount || 0}</td>
                <td className="p-3"><ScoreBar score={c.reliabilityScore ?? 100} /></td>
                <td className="p-3">{c.blocked ? <span className="badge bg-red-100 text-red-700">Blocked</span> : <span className="badge bg-green-100 text-green-700">Active</span>}</td>
                <td className="p-3 text-right space-x-2">
                  <button onClick={() => openDetail(c.phone)} className="text-brand-600 hover:underline">History</button>
                  <button onClick={() => toggleBlock(c.phone, !c.blocked)} className={c.blocked ? 'text-green-600 hover:underline' : 'text-red-500 hover:underline'}>
                    {c.blocked ? 'Unblock' : 'Block'}
                  </button>
                </td>
              </tr>
            ))}
            {customers.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-slate-400">No customers yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Detail drawer */}
      {detail && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Customer details" onClick={() => setDetail(null)}>
          <div className="bg-black/40 flex-1" />
          <div ref={panelRef} tabIndex={-1} className="w-full max-w-md bg-white h-full overflow-y-auto p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start">
              <div>
                <h2 className="text-xl font-bold">{detail.customer.name}</h2>
                <p className="text-slate-500">{detail.customer.phone}</p>
                {detail.customer.email && <p className="text-slate-500 text-sm">{detail.customer.email}</p>}
              </div>
              <button onClick={() => setDetail(null)} aria-label="Close" className="text-slate-400 text-2xl leading-none">×</button>
            </div>

            <div className="grid grid-cols-3 gap-2 mt-4 text-center">
              <div className="card p-3"><div className="text-lg font-bold">{detail.orders.length}</div><div className="text-xs text-slate-400">Orders</div></div>
              <div className="card p-3"><div className="text-lg font-bold">{detail.customer.noShowCount || 0}</div><div className="text-xs text-slate-400">No-shows</div></div>
              <div className="card p-3"><div className="text-lg font-bold">{detail.customer.reliabilityScore ?? 100}</div><div className="text-xs text-slate-400">Score</div></div>
            </div>

            <button
              onClick={() => toggleBlock(detail.customer.phone, !detail.customer.blocked)}
              className={`w-full mt-4 btn ${detail.customer.blocked ? 'bg-green-500 text-white' : 'bg-red-500 text-white'}`}>
              {detail.customer.blocked ? 'Unblock this customer' : 'Block this customer'}
            </button>

            <h3 className="font-bold mt-6 mb-2">Order History</h3>
            <div className="space-y-2">
              {detail.orders.map((o) => (
                <div key={o.id} className="card p-3 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="font-mono font-semibold">{o.id}</span>
                    <StatusBadge status={o.status} />
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{new Date(o.createdAt).toLocaleString()} · {npr(o.totals.grandTotal)} · {o.payment.method.toUpperCase()}</div>
                </div>
              ))}
              {detail.orders.length === 0 && <p className="text-slate-400 text-sm">No orders.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
