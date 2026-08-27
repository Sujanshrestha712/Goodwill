import { Router } from 'express';
import db from '../db.js';
import { requireAdmin } from '../middleware/auth.js';
import { ORDER_STATUSES, TERMINAL_STATUSES, isForwardStatusMove } from './orders.js';
import { notifyCustomerStatus, emailCustomerBill } from '../services/notify.js';

const router = Router();
router.use(requireAdmin); // everything below requires a valid admin token

// GET /api/admin/stats -> dashboard summary
router.get('/stats', (req, res) => {
  res.json({
    ...db.orders.stats(ORDER_STATUSES),
    totalCustomers: db.count('customers'),
    unreadInquiries: db.count('inquiries', (i) => !i.read),
  });
});

// GET /api/admin/orders?status=&q=&from=&to=&limit=&offset=
router.get('/orders', (req, res) => {
  const { status, q, from, to, limit, offset } = req.query;
  const { rows, total, limit: usedLimit, offset: usedOffset } = db.orders.list({ status, q, from, to, limit, offset });
  res.json({ orders: rows, total, limit: usedLimit, offset: usedOffset });
});

// GET /api/admin/orders/map -> active orders with coordinates for route planning
router.get('/orders/map', (req, res) => {
  const active = db.orders.activeForMap().map((o) => ({
    id: o.id,
    billNo: o.billNo,
    customer: o.customer.name,
    phone: o.customer.phone,
    status: o.status,
    pickup: o.addresses.pickup,
    delivery: o.addresses.delivery,
  }));
  res.json(active);
});

// PATCH /api/admin/orders/:id/status  { status }
router.patch('/orders/:id/status', (req, res) => {
  const { status } = req.body;
  if (![...ORDER_STATUSES, 'Cancelled'].includes(status))
    return res.status(400).json({ error: 'Invalid status' });
  const order = db.orders.getById(req.params.id.toUpperCase());
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (TERMINAL_STATUSES.includes(order.status))
    return res.status(409).json({ error: `This order is already ${order.status} and can't be changed further.` });
  if (!isForwardStatusMove(order.status, status))
    return res.status(409).json({ error: `Can't change status from "${order.status}" back to "${status}" — status can only move forward.` });

  const statusHistory = [...(order.statusHistory || []), { status, at: new Date().toISOString() }];

  // If a COD order is cancelled, ding the customer's reliability score (no-show tracking).
  if (status === 'Cancelled' && order.payment.method === 'cod') {
    const cust = db.find('customers', (c) => c.phone === order.customer.phone);
    if (cust) {
      db.update('customers', (c) => c.phone === cust.phone, {
        noShowCount: (cust.noShowCount || 0) + 1,
        reliabilityScore: Math.max(0, (cust.reliabilityScore ?? 100) - 25),
      });
    }
  }

  const updated = db.orders.update(order.id, { status, statusHistory });

  // Keep the customer informed on meaningful status changes.
  if (status !== 'Cancelled') notifyCustomerStatus(updated).catch((e) => console.error('[admin] notify error:', e.message));

  res.json(updated);
});

// PATCH /api/admin/orders/:id/payment  { status, reason? }
const PAYMENT_STATUSES = ['pending', 'paid', 'unpaid'];
router.patch('/orders/:id/payment', (req, res) => {
  const { status, reason } = req.body;
  if (!PAYMENT_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid payment status' });
  const current = db.orders.getById(req.params.id.toUpperCase());
  if (!current) return res.status(404).json({ error: 'Order not found' });

  // Who changed a payment's status, and from/to what, wasn't recorded at all
  // before — unlike order-status changes, which already append to
  // statusHistory[]. Mirror that pattern here rather than inventing a
  // separate log, so it shows up wherever the order itself is already read.
  const entry = {
    from: current.payment.status,
    to: status,
    by: req.user.username,
    at: new Date().toISOString(),
  };
  const reasonStr = String(reason ?? '').trim().slice(0, 200);
  if (reasonStr) entry.reason = reasonStr;
  const history = [...(current.payment.history || []), entry];

  const updated = db.orders.update(current.id, { payment: { ...current.payment, status, history } });
  res.json(updated);
});

// PATCH /api/admin/orders/:id/finalize-price  { itemId, finalPriceNPR }
// Range-priced items (e.g. Lehenga) get their real price set here once the
// shop has actually handled the piece. Once every pending item on the order
// has a final price, the order's real grandTotal locks in.
router.patch('/orders/:id/finalize-price', (req, res) => {
  const order = db.orders.getById(req.params.id.toUpperCase());
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const { itemId } = req.body;
  const finalPriceNPR = Number(req.body.finalPriceNPR);
  if (!Number.isFinite(finalPriceNPR) || finalPriceNPR <= 0)
    return res.status(400).json({ error: 'finalPriceNPR must be a positive number.' });

  const itemIndex = order.items.findIndex((i) => i.id === itemId && i.priceType === 'range' && i.finalPriceNPR == null);
  if (itemIndex === -1) return res.status(404).json({ error: 'No pending (range-priced) item with that ID on this order.' });

  const items = order.items.map((it, idx) => (idx === itemIndex ? { ...it, finalPriceNPR } : it));
  const stillPending = items.some((it) => it.priceType === 'range' && it.finalPriceNPR == null);

  let totals = { ...order.totals, hasPending: stillPending };
  if (!stillPending) {
    // Every line is now definite — lock in the real grand total. The deposit
    // already paid (amountDueNow) is fixed at whatever was collected at order
    // time — only the at-delivery balance grows to absorb the newly-priced
    // item(s), never the deposit itself.
    const confirmedSubtotal = items.reduce((s, it) => s + (it.priceType === 'fixed' ? it.priceNPR : it.finalPriceNPR) * it.qty, 0);
    const grandTotal = confirmedSubtotal + order.totals.deliveryFee - (order.totals.discountNPR || 0);
    const amountDueNow = order.totals.amountDueNow ?? 0;
    totals = { ...totals, confirmedSubtotal, grandTotal, amountDueAtDelivery: grandTotal - amountDueNow };
  }

  const updated = db.orders.update(order.id, { items, totals });

  // Every item is priced now — send the customer a clean, complete bill
  // instead of leaving them to piece the final number together themselves.
  if (!stillPending) {
    emailCustomerBill(updated, { final: true }).catch((e) => console.error('[admin] final bill email error:', e.message));
  }

  res.json(updated);
});

// A malformed percent-encoded phone segment throws URIError — catch it here
// so it's a clean 400 instead of falling through to the generic 500 handler.
function decodePhoneParam(raw) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

// GET /api/admin/customers  (with order history summary)
router.get('/customers', (req, res) => {
  const orderCounts = db.orders.countsByPhone(); // one grouped query, not one per customer
  const customers = db.all('customers').map((c) => ({
    ...c,
    orders: orderCounts.get(c.phone) || 0,
  }));
  res.json(customers);
});

// GET /api/admin/customers/:phone  -> full history
router.get('/customers/:phone', (req, res) => {
  const phone = decodePhoneParam(req.params.phone);
  if (phone == null) return res.status(400).json({ error: 'Invalid phone parameter' });
  const customer = db.find('customers', (c) => c.phone === phone);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  res.json({ customer, orders: db.orders.getByPhone(phone) });
});

// PATCH /api/admin/customers/:phone/block  { blocked: true|false }
router.patch('/customers/:phone/block', (req, res) => {
  const phone = decodePhoneParam(req.params.phone);
  if (phone == null) return res.status(400).json({ error: 'Invalid phone parameter' });
  const updated = db.update('customers', (c) => c.phone === phone, { blocked: !!req.body.blocked });
  if (!updated) return res.status(404).json({ error: 'Customer not found' });
  res.json(updated);
});

// GET /api/admin/inquiries -> Contact page messages, newest first
router.get('/inquiries', (req, res) => {
  const inquiries = [...db.all('inquiries')].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(inquiries);
});

// PATCH /api/admin/inquiries/:id/read  { read: true|false }
router.patch('/inquiries/:id/read', (req, res) => {
  const updated = db.update('inquiries', (i) => i.id === req.params.id, { read: !!req.body.read });
  if (!updated) return res.status(404).json({ error: 'Inquiry not found' });
  res.json(updated);
});

export default router;
