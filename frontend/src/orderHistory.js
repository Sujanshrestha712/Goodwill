// The orders placed from THIS device, so a customer who never signed up for
// membership can still find what they ordered.
//
// Kept separately from the booking draft (draft.js), which expires after 8
// hours and is cleared on checkout — this is the opposite, a long-lived
// record that outlives the order itself.
//
// Only an order's own ID unlocks its details (see /track/:id), and that ID is
// already in this browser because this browser placed the order. So storing
// it here gives away nothing that is not already here, and nothing is sent
// anywhere. Clearing browser data loses the list; the phone-OTP recovery on
// the My Bookings page exists for exactly that case.
const KEY = 'gw_my_orders';
const MAX = 40;

// Statuses an order can never move out of. Anything else may have advanced
// since it was stored, so the page re-checks those (and only those) against
// the server — which keeps the refresh to a couple of requests rather than
// one per order, against a /track endpoint capped at 40 lookups per IP.
export const TERMINAL = ['Delivered', 'Cancelled'];
export const isTerminal = (status) => TERMINAL.includes(status);

export function loadOrders() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(raw) ? raw.filter((o) => o && typeof o.id === 'string') : [];
  } catch {
    return [];
  }
}

function save(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* private mode or a full quota — the list is a convenience, never the record */
  }
}

// Called once an order is actually placed. Stores a snapshot so the list can
// render instantly, offline and without a single request.
export function rememberOrder(order) {
  if (!order?.id) return;
  const entry = {
    id: order.id,
    billNo: order.billNo ?? null,
    createdAt: order.createdAt ?? new Date().toISOString(),
    status: order.status ?? 'Received',
    deliveryDate: order.deliveryDate ?? null,
    itemNames: (order.items ?? []).map((i) => (i.qty > 1 ? `${i.name} × ${i.qty}` : i.name)),
    grandTotal: order.totals?.grandTotal ?? null,
    hasPending: order.totals?.hasPending === true,
  };
  save([entry, ...loadOrders().filter((o) => o.id !== entry.id)]);
}

// Merge in whatever the server reported — either a refreshed status for one
// order, or a whole history recovered by phone OTP. Server data wins over the
// stored snapshot; orders only this device knows about are kept.
export function mergeOrders(incoming) {
  const byId = new Map(loadOrders().map((o) => [o.id, o]));
  for (const o of incoming) {
    if (!o?.id) continue;
    byId.set(o.id, { ...byId.get(o.id), ...o });
  }
  const merged = [...byId.values()].sort(
    (a, b) => new Date(b.createdAt ?? 0) - new Date(a.createdAt ?? 0)
  );
  save(merged);
  return merged;
}

export function forgetOrder(id) {
  const next = loadOrders().filter((o) => o.id !== id);
  save(next);
  return next;
}
