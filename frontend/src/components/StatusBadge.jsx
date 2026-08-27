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

export function PaymentBadge({ method, status }) {
  const color =
    status === 'paid' ? 'bg-green-100 text-green-700' : status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600';
  return (
    <span className={`badge ${color}`}>
      {method?.toUpperCase()} · {status}
    </span>
  );
}
