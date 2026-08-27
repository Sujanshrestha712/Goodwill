import { useState } from 'react';
import api from '../api.js';

// Self-cancel control — only offered before pickup; once the shop has the
// item in hand, cancelling needs to go through them directly. Deliberately
// understated (plain text, no card/button styling) — this isn't something to
// make easy or inviting to reach for. Shared by Track.jsx and Invoice.jsx so
// the flow (and its state) only exists in one place.
export default function CancelOrderControl({ order, setOrder, className = '' }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  if (order.status !== 'Received') return null;

  async function confirmCancel() {
    setCancelling(true); setCancelError('');
    try {
      setOrder(await api.cancelOrder(order.id, cancelReason));
      setCancelOpen(false);
    } catch (err) {
      setCancelError(err.message);
    } finally {
      setCancelling(false);
    }
  }

  if (!cancelOpen) {
    return (
      <button onClick={() => setCancelOpen(true)} className={`text-xs text-slate-400 hover:text-red-500 hover:underline ${className}`}>
        Cancel this order
      </button>
    );
  }

  return (
    <div className={`text-xs text-slate-500 ${className}`}>
      <div className="mb-1.5">Cancel this order?</div>
      <textarea
        aria-label="Cancellation reason (optional)"
        className="input text-xs min-h-[50px] resize-y" maxLength={300}
        placeholder="Reason (optional)" value={cancelReason}
        onChange={(e) => setCancelReason(e.target.value)}
      />
      {cancelError && <div className="text-red-600 mt-1">{cancelError}</div>}
      <div className="flex gap-3 mt-1.5">
        <button onClick={confirmCancel} disabled={cancelling} className="text-red-500 hover:underline disabled:opacity-50">
          {cancelling ? 'Cancelling…' : 'Yes, cancel'}
        </button>
        <button onClick={() => setCancelOpen(false)} className="text-slate-400 hover:underline">Never mind</button>
      </div>
    </div>
  );
}
