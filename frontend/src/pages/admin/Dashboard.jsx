import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import api, { npr } from '../../api.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { PackageIcon, PendingIcon, CashIcon, CustomersIcon } from '../../components/Icons.jsx';

const cards = [
  { key: 'totalOrders', label: 'Total Orders', Icon: PackageIcon, color: 'from-brand-600 to-brand-900' },
  { key: 'pendingOrders', label: 'Pending Orders', Icon: PendingIcon, color: 'from-amber-400 to-amber-600' },
  { key: 'revenueNPR', label: 'Revenue (NPR)', Icon: CashIcon, color: 'from-green-400 to-green-600', money: true },
  { key: 'totalCustomers', label: 'Customers', Icon: CustomersIcon, color: 'from-purple-400 to-purple-600' },
];

export default function Dashboard() {
  useDocumentTitle('Admin Dashboard');
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.stats().then(setStats).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="text-red-500">{error}</div>;
  if (!stats) return <div className="text-slate-400">Loading dashboard…</div>;

  const maxStatusCount = Math.max(1, ...Object.values(stats.byStatus));

  return (
    <div>
      <h1 className="text-2xl md:text-3xl font-extrabold mb-1">Dashboard</h1>
      <p className="text-slate-500 mb-6">Overview of your dry cleaning business · <span className="italic text-accent-600">Best services for the best people</span></p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c, i) => (
          <motion.div key={c.key} initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}
            className={`rounded-2xl p-5 text-white bg-gradient-to-br ${c.color} shadow-soft transition-transform hover:-translate-y-1`}>
            <div className="drop-shadow-sm"><c.Icon size={28} strokeWidth={1.6} /></div>
            <div className="mt-3 text-3xl font-extrabold">{c.money ? npr(stats[c.key]) : stats[c.key]}</div>
            <div className="text-white/80 text-sm">{c.label}</div>
          </motion.div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mt-6">
        <div className="card p-6">
          <h2 className="font-bold mb-4">Orders by Status</h2>
          <div className="space-y-3">
            {Object.entries(stats.byStatus).map(([status, count]) => (
              <div key={status}>
                <div className="flex justify-between text-sm mb-1"><span>{status}</span><span className="font-semibold">{count}</span></div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-brand-600 to-accent-500 rounded-full transition-all" style={{ width: `${(count / maxStatusCount) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-6">
          <h2 className="font-bold mb-4">Quick Info</h2>
          <ul className="space-y-3 text-sm">
            <li className="flex justify-between"><span className="text-slate-500">Delivered orders</span><b>{stats.deliveredOrders}</b></li>
            <li className="flex justify-between"><span className="text-slate-500">Paid revenue</span><b className="text-green-600">{npr(stats.paidRevenueNPR)}</b></li>
            <li className="flex justify-between"><span className="text-slate-500">COD payments pending</span><b>{stats.codPending}</b></li>
            <li className="flex justify-between">
              <span className="text-slate-500">New inquiries</span>
              <b className={stats.unreadInquiries > 0 ? 'text-accent-600' : ''}>{stats.unreadInquiries}</b>
            </li>
          </ul>
          <div className="mt-5 flex gap-2">
            <Link to="/admin/orders" className="btn-blue !py-2 text-sm">View Orders</Link>
            <Link to="/admin/map" className="btn-outline !py-2 text-sm">Route Map</Link>
            {stats.unreadInquiries > 0 && <Link to="/admin/inquiries" className="btn-outline !py-2 text-sm">View Inquiries</Link>}
          </div>
        </div>
      </div>
    </div>
  );
}
