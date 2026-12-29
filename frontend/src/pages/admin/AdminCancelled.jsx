import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { npr } from '../../api.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

// Last time this order actually became Cancelled, and who did it — read off
// statusHistory rather than trusted from a flat field, since the order's
// `status` alone doesn't say when or by whom.
function cancelledEntry(o) {
  return [...(o.statusHistory || [])].reverse().find((h) => h.status === 'Cancelled');
}

export default function AdminCancelled() {
  useDocumentTitle('Admin · Cancelled Orders');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      // The endpoint answers with an envelope - { orders, total, limit,
      // offset } - not a bare array. Storing the envelope and then calling
      // .map() on it crashed this page on every visit.
      const res = await api.adminOrders('?status=Cancelled');
      setOrders(res.orders ?? []);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  return (
    <div>
      <h1 className="text-2xl font-extrabold mb-1">Cancelled Orders</h1>
      <p className="text-slate-500 mb-5">
        Orders cancelled by a customer or the shop. Kept here on their own so nothing gets lost or mixed up with active orders.
      </p>

      {loading ? (
        <div className="text-slate-400 py-10 text-center">Loading…</div>
      ) : orders.length === 0 ? (
        <div className="card p-10 text-center text-slate-400">No cancelled orders.</div>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => {
            const entry = cancelledEntry(o);
            const byCustomer = entry?.by === 'customer';
            return (
              <div key={o.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-800">{o.id}</span>
                      <span className={`badge ${byCustomer ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>
                        Cancelled by {byCustomer ? 'customer' : 'shop'}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-700 mt-0.5">{o.customer.name} · {o.customer.phone}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{new Date(entry?.at || o.createdAt).toLocaleString()}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold">{npr(o.totals.grandTotal)}</div>
                    <Link to={`/invoice/${o.id}`} className="text-xs text-brand-700 hover:underline">View bill</Link>
                  </div>
                </div>
                <div className="mt-3 text-sm text-slate-600">
                  {o.items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
                </div>
                {o.cancelReason && (
                  <div className="mt-2 text-sm bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2">
                    <b>Reason:</b> {o.cancelReason}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
