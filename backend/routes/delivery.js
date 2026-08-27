// Delivery-staff portal API. Protected — role 'delivery' (or 'owner') only.
import { Router } from 'express';
import db from '../db.js';
import { requireDelivery } from '../middleware/auth.js';
import { notifyCustomerStatus, notifyOwnerPickedUp } from '../services/notify.js';
import { saveDeliveryPhoto, DELIVERY_PHOTO_URL_RE, saveSignature } from '../services/uploads.js';
import { TERMINAL_STATUSES, isForwardStatusMove } from './orders.js';

const router = Router();
router.use(requireDelivery);

// Statuses the delivery person is allowed to set from their portal.
const DELIVERY_ALLOWED = ['Picked Up', 'Out for Delivery', 'Delivered'];

const RECENT_TERMINAL_DAYS = 7; // keep the Delivered/Cancelled tabs from growing forever

// When an order most recently reached its current (terminal) status —
// Delivered or Cancelled. Falls back to createdAt if that status is somehow
// missing from history (shouldn't happen, but never worth a crash over).
function terminalAt(order) {
  const entry = [...(order.statusHistory || [])].reverse().find((h) => h.status === order.status);
  return entry?.at || order.createdAt;
}

// GET /api/delivery/orders -> queue, oldest first. Includes recently-delivered
// AND recently-cancelled orders too (so the portal has 5 clear groups: pick
// up / in progress / to be delivered / delivered / cancelled) — a cancelled
// order stays visible here rather than just disappearing, so nobody keeps
// heading out for a pickup/delivery that's no longer happening.
router.get('/orders', (req, res) => {
  const cutoff = new Date(Date.now() - RECENT_TERMINAL_DAYS * 86400000).toISOString();
  const orders = db.orders.deliveryQueue(cutoff, terminalAt).map((o) => ({
    id: o.id,
    billNo: o.billNo,
    status: o.status,
    customer: o.customer,
    items: o.items,
    totals: o.totals,
    addresses: o.addresses,
    pickup: o.pickup,
    deliveryDate: o.deliveryDate,
    payment: { method: o.payment.method, channel: o.payment.channel, depositPercent: o.payment.depositPercent, status: o.payment.status },
    photos: o.photos || [],
    signature: o.signature || null,
    cancelReason: o.cancelReason || null,
    createdAt: o.createdAt,
  }));
  res.json(orders);
});

// POST /api/delivery/photo  { dataUrl } -> stores a condition/damage photo,
// returns its URL. Separate from PATCH .../photos below so the (potentially
// slow) upload and the (fast) "attach it to this order" step can each fail
// independently with a clear error.
router.post('/photo', (req, res) => {
  try {
    const url = saveDeliveryPhoto(req.body?.dataUrl);
    res.status(201).json({ url });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

const MAX_PHOTOS_PER_ORDER = 6;

// PATCH /api/delivery/orders/:id/photos  { photoUrl } -> attach an
// already-uploaded photo to an order (e.g. proof of pre-existing damage
// found at pickup, or the item's condition at delivery).
router.patch('/orders/:id/photos', (req, res) => {
  const order = db.orders.getById(String(req.params.id).trim().toUpperCase());
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const photoUrl = String(req.body?.photoUrl || '');
  if (!DELIVERY_PHOTO_URL_RE.test(photoUrl)) return res.status(400).json({ error: 'Invalid photo.' });

  const existing = order.photos || [];
  if (existing.length >= MAX_PHOTOS_PER_ORDER) return res.status(400).json({ error: `Maximum ${MAX_PHOTOS_PER_ORDER} photos per order.` });

  const photos = [...existing, { url: photoUrl, uploadedAt: new Date().toISOString() }];
  const updated = db.orders.update(order.id, { photos });
  res.json(updated);
});

// PATCH /api/delivery/orders/:id/signature  { dataUrl } -> the customer's
// signature captured on the delivery guy's device at drop-off, proof of
// delivery. One per order (a later capture replaces the earlier one — e.g.
// a mis-drawn signature redone on the spot); not required to mark an order
// Delivered, same as condition photos aren't.
router.patch('/orders/:id/signature', (req, res) => {
  const order = db.orders.getById(String(req.params.id).trim().toUpperCase());
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.status === 'Cancelled') return res.status(409).json({ error: 'This order was cancelled.' });

  let url;
  try {
    url = saveSignature(req.body?.dataUrl);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const updated = db.orders.update(order.id, { signature: { url, capturedAt: new Date().toISOString() } });
  res.json(updated);
});

// PATCH /api/delivery/orders/:id/status  { status }
router.patch('/orders/:id/status', (req, res) => {
  const { status } = req.body;
  if (!DELIVERY_ALLOWED.includes(status))
    return res.status(400).json({ error: 'Delivery staff can only set: ' + DELIVERY_ALLOWED.join(', ') });

  const order = db.orders.getById(String(req.params.id).trim().toUpperCase());
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (TERMINAL_STATUSES.includes(order.status))
    return res.status(409).json({ error: `This order is already ${order.status} and can't be changed further.` });
  if (!isForwardStatusMove(order.status, status))
    return res.status(409).json({ error: `Can't change status from "${order.status}" back to "${status}" — status can only move forward.` });

  const statusHistory = [...(order.statusHistory || []), { status, at: new Date().toISOString(), by: 'delivery' }];
  const updated = db.orders.update(order.id, { status, statusHistory });

  // Tell the customer (SMS + email). Don't block the response.
  notifyCustomerStatus(updated).catch((e) => console.error('[delivery] notify error:', e.message));

  // The owner wants to know as soon as an item is physically in hand.
  if (status === 'Picked Up') {
    notifyOwnerPickedUp(updated).catch((e) => console.error('[delivery] owner notify error:', e.message));
  }

  res.json(updated);
});

export default router;
