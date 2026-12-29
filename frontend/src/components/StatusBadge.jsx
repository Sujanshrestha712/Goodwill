import { WarningIcon, DueTodayIcon, DueSoonIcon } from './Icons.jsx';

const MAP = {
  Received: 'bg-slate-100 text-slate-700',
  'Picked Up': 'bg-indigo-100 text-indigo-700',
  'In Progress': 'bg-blue-100 text-blue-700',
  Ready: 'bg-amber-100 text-amber-700',
  'Out for Delivery': 'bg-purple-100 text-purple-700',
  Delivered: 'bg-green-100 text-green-700',
  Cancelled: 'bg-red-100 text-red-700',
};

export default function StatusBadge({ status }) {
  return <span className={`badge ${MAP[status] || 'bg-slate-100 text-slate-700'}`}>{status}</span>;
}

// Renders what api.js's dueBadge() reported. The helper names the urgency;
// this picks the picture, so both the admin list and the rider's screen show
// an overdue pickup exactly the same way.
const DUE_ICONS = { overdue: WarningIcon, today: DueTodayIcon, soon: DueSoonIcon };

export function DueBadge({ due, className = '' }) {
  if (!due) return null;
  const Icon = DUE_ICONS[due.icon] ?? WarningIcon;
  return (
    <span className={`badge inline-flex items-center gap-1 ${due.cls} ${className}`}>
      <Icon size={13} />
      {due.text}
    </span>
  );
}

export function PaymentBadge({ method, status }) {
  const color =
    status === 'paid' ? 'bg-green-100 text-green-700' : status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600';
  return (
    <span className={`badge ${color}`}>
      {method?.toUpperCase()} · {status}
    </span>
  );
}
