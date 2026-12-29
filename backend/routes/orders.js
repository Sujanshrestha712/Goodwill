import { Router } from 'express';
import { customAlphabet } from 'nanoid';
import db from '../db.js';
import { notifyNewOrder, emailCustomerBill, notifyOwnerCancelled } from '../services/notify.js';
import { savePaymentProof, PROOF_URL_RE } from '../services/uploads.js';
import { rateLimit } from '../services/ratelimit.js';
import { computeDeliveryFee, FREE_DELIVERY_MIN, isWithinValley, isWithinQuickServiceZone } from '../services/geo.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

// A JSON value that parses fine but isn't the plain object a field is
// destructured from downstream (most commonly an explicit `null`, which — unlike
// `undefined` — does NOT trigger a destructuring default). Used to reject a
// malformed but syntactically valid body cleanly instead of crashing on the
// first `.property` access.
const isPlainObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

const router = Router();

export const ORDER_STATUSES = [
  'Received',
  'Picked Up',
  'In Progress',
  'Ready',
  'Out for Delivery',
  'Delivered',
];

// Delivered/Cancelled are terminal — nothing legitimately moves an order
// back out of either one (a stale tab or a retried/duplicate request
// otherwise could). Shared by admin.js and delivery.js's status routes.
export const TERMINAL_STATUSES = ['Delivered', 'Cancelled'];

// The array order above IS the intended workflow sequence, so a status
// change is only legitimate moving strictly forward through it (skipping
// ahead is fine — e.g. an in-store drop-off skips "Picked Up" — but going
// backward, or re-setting the same status, never reflects real progress and
// previously had nothing stopping it, e.g. via the admin status dropdown).
// 'Cancelled' is always reachable independent of this ordering; the caller
// is expected to have already rejected changes away from a terminal status.
export function isForwardStatusMove(fromStatus, toStatus) {
  if (toStatus === 'Cancelled') return true;
  const fromIdx = ORDER_STATUSES.indexOf(fromStatus);
  const toIdx = ORDER_STATUSES.indexOf(toStatus);
  if (fromIdx === -1 || toIdx === -1) return false;
  return toIdx > fromIdx;
}

const ONLINE_METHODS = ['esewa', 'khalti', 'bank'];

// Deposits: the customer picks how much of the total to pay up front, as
// long as it clears a method-specific floor. Computed against the CONFIRMED
// total only (never the pending/range-priced portion), so a deposit is
// always possible even when part of the cart's price isn't determined yet.
//
// COD's floor is 0: Cash on Delivery means what it says, and an order can be
// placed with nothing paid now and the whole amount collected in cash at the
// door. The slider is still there, so a customer who wants to prepay part of
// it can. Choosing eSewa/Khalti/Bank directly means paying now by definition,
// so those keep a real floor — there's no cash-at-the-door backstop on an
// order the customer never intended to settle in person.
//
// A zero deposit means there is nothing to pay through a channel and nothing
// to screenshot, so channel/proof are required only when depositPercent > 0
// (see the payment block below). Phone OTP still gates every order either
// way — the deposit is commitment against no-shows, not authentication.
const COD_MIN_DEPOSIT_PERCENT = 0;
const ONLINE_MIN_DEPOSIT_PERCENT = 30;

// NPR-per-100-spent earn rate for membership points (order subtotal only —
// delivery fee never counts toward points).
const POINTS_PER_100 = 2.25;
const pointsFor = (subtotal) => Math.round((subtotal / 100) * POINTS_PER_100 * 100) / 100;

// Unique customer order code, e.g. "XK7Q2RJM" — this is the ONLY thing that
// protects a customer's name/phone/address/order from anyone who finds it on
// the public tracking page, so it needs real unguessable-secret strength, not
// just "looks random." 8 characters from a 32-symbol alphabet (same safe set
// already used for membership redeem codes — no 0/O/1/I/L, so it's never
// ambiguous to read off a receipt or type back in) is ~1.1 trillion possible
// codes — even a large distributed brute-force attempt is impractical against
// that, layered on top of the existing per-IP rate limit on /track/:id.
// Random (never sequential), so it also can't be enumerated. Retries on
// collision, though at this size a real collision is vanishingly unlikely.
const orderCodeAlphabet = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8);
function generateOrderCode() {
  for (let i = 0; i < 60; i++) {
    const code = orderCodeAlphabet();
    if (!db.orders.getById(code)) return code;
  }
  // Practically unreachable fallback — a touch longer for extra margin.
  return orderCodeAlphabet() + orderCodeAlphabet().slice(0, 3);
}

// Trim + hard-cap a user-supplied string so nothing oversized reaches the DB.
const capStr = (v, max) => String(v ?? '').trim().slice(0, max);

// Recompute the item subtotal server-side from trusted catalog prices (never
// trust client totals). Delivery fee is priced separately (see totalsFor)
// since it depends on distance, not just the cart.
//
// Some items (e.g. Lehenga) are 'range'-priced — the real charge depends on
// the piece's condition/size, only knowable once the shop actually handles
// it. Those can't contribute a definite amount to the subtotal, so this
// reports two numbers: confirmedSubtotal (fixed-price items only — the real
// amount that can be charged today) and estimatedSubtotal (confirmed + each
// pending item's midpoint — used only for the free-delivery threshold and
// points, never shown to the customer as a real charge). hasPending flags
// whether any range item is in the cart at all.
function priceOrder(cartItems) {
  // Fetch the catalog once, not once per cart line (a 100-line cart used to
  // mean 100 full scans of the items table).
  const catalog = new Map(db.all('items').map((i) => [i.id, i]));
  const items = [];
  for (const line of cartItems.slice(0, 100)) {
    if (!line || typeof line !== 'object') continue; // a malformed cart line (e.g. null) is skipped, not crashed on
    const item = catalog.get(line.id);
    if (!item || item.active === false) continue;
    const qty = Math.min(999, Math.max(1, Math.floor(Number(line.qty) || 1)));
    const isRange = item.priceType === 'range';
    items.push({
      id: item.id,
      name: item.name,
      unit: item.unit,
      qty,
      quickService: item.quickService === true,
      priceType: isRange ? 'range' : 'fixed',
      priceNPR: isRange ? null : item.priceNPR,
      priceMin: isRange ? item.priceMin : null,
      priceMax: isRange ? item.priceMax : null,
      finalPriceNPR: null, // set by admin once a pending item's real price is known — see PATCH /admin/orders/:id/finalize-price
      estimatedPriceNPR: isRange ? Math.round((item.priceMin + item.priceMax) / 2) : item.priceNPR,
    });
  }
  const confirmedSubtotal = items.filter((i) => i.priceType === 'fixed').reduce((s, i) => s + i.priceNPR * i.qty, 0);
  const estimatedSubtotal = items.reduce((s, i) => s + i.estimatedPriceNPR * i.qty, 0);
  const hasPending = items.some((i) => i.priceType === 'range');
  // The WHOLE order only qualifies for quick turnaround if every item in it
  // does — one slow item makes the slower timeline the real one.
  const allQuickService = items.length > 0 && items.every((i) => i.quickService);
  return { items, confirmedSubtotal, estimatedSubtotal, hasPending, allQuickService };
}

// Free-delivery threshold and the per-km/flat fee both use the estimate —
// it's the best number available until pending items are priced, and a
// delivery run still has to be priced/waived at time of booking either way.
// grandTotal is only the REAL final amount when nothing is pending; callers
// must check hasPending before treating it as the amount to charge.
function totalsFor(confirmedSubtotal, estimatedSubtotal, deliveryLoc, isQuickService = false) {
  const { fee, free } = computeDeliveryFee(estimatedSubtotal, deliveryLoc, isQuickService);
  return {
    confirmedSubtotal,
    estimatedSubtotal,
    deliveryFee: fee,
    freeDelivery: free,
    grandTotal: confirmedSubtotal + fee,
    estimatedGrandTotal: estimatedSubtotal + fee,
  };
}

// Looks up an unused membership redemption code, scoped to its owning member
// (a discount code only works together with the membership ID that earned it).
function findValidRedemption(membershipId, code) {
  const id = capStr(membershipId, 20);
  const c = capStr(code, 12).toUpperCase();
  if (!id || !c) return null;
  const member = db.find('members', (m) => m.membershipId === id);
  if (!member) return null;
  const redemption = (member.redemptions || []).find((r) => r.code === c && !r.used);
  return redemption ? { member, redemption } : null;
}

// Upsert customer record + maintain reliability score.
function upsertCustomer({ name, phone, email }) {
  let customer = db.find('customers', (c) => c.phone === phone);
  if (!customer) {
    customer = {
      phone,
      name,
      email: email || '',
      reliabilityScore: 100,
      noShowCount: 0,
      totalOrders: 0,
      blocked: false,
      createdAt: new Date().toISOString(),
    };
    db.insert('customers', customer);
  } else {
    db.update('customers', (c) => c.phone === phone, { name, email: email || customer.email });
  }
  return customer;
}

// POST /api/orders/quote  { cart, delivery: {lat,lng}, pickup: {lat,lng}, membershipId?, redeemCode? }
// -> live totals (no order created, no OTP needed). Lets the checkout page show
// the customer an accurate price — including the exact QR amount for online
// payment, any active membership discount, the real minimum lead time (3 days,
// or 1 if the whole cart is Quick Service eligible), and whether the pickup
// pin is inside Kathmandu Valley — before they place the order.
router.post('/quote', (req, res) => {
  const limit = rateLimit(`quote:ip:${req.ip}`, { max: 120, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });

  const { cart = [], delivery = {}, pickup = {}, membershipId, redeemCode } = req.body || {};
  if (!Array.isArray(cart) || cart.length === 0) return res.status(400).json({ error: 'Cart is empty.' });

  const { items, confirmedSubtotal, estimatedSubtotal, hasPending, allQuickService } = priceOrder(cart);
  const base = totalsFor(confirmedSubtotal, estimatedSubtotal, delivery, allQuickService);
  const mixedCart = items.some((i) => i.quickService) && items.some((i) => !i.quickService);

  // Soft-validate the discount here (quote is just a preview) — the real,
  // strict check + "mark as used" happens at order creation.
  let discountNPR = 0;
  let discountValid = false;
  if (redeemCode) {
    const found = findValidRedemption(membershipId, redeemCode);
    if (found) {
      discountNPR = Math.min(found.redemption.discountNPR, base.grandTotal);
      discountValid = true;
    }
  }

  const pickupInValley = pickup?.lat != null && pickup?.lng != null ? isWithinValley(pickup.lat, pickup.lng) : null;
  // Only meaningful (non-null) once the cart is all Quick Service and the
  // relevant pin is set — a normal-service order never has a zone opinion.
  const pickupInQuickZone =
    allQuickService && pickup?.lat != null && pickup?.lng != null ? isWithinQuickServiceZone(pickup.lat, pickup.lng) : null;
  const deliveryInQuickZone =
    allQuickService && delivery?.lat != null && delivery?.lng != null ? isWithinQuickServiceZone(delivery.lat, delivery.lng) : null;

  res.json({
    ...base,
    discountNPR,
    discountValid,
    grandTotal: base.grandTotal - discountNPR,
    freeDeliveryMin: FREE_DELIVERY_MIN,
    minLeadDays: allQuickService ? MIN_LEAD_DAYS_QUICK : MIN_LEAD_DAYS_NORMAL,
    quickServiceEligible: allQuickService,
    mixedCart, // true = cart has both Quick Service and normal items — not orderable as-is
    pickupInValley, // null = no pin set yet, true/false = known
    pickupInQuickZone, // null = n/a (not Quick Service, or no pin yet), true/false = known
    deliveryInQuickZone,
    hasPending, // true = cart has a range-priced item — no definite grandTotal yet, online payment unavailable
    pendingItems: items.filter((i) => i.priceType === 'range').map((i) => ({ name: i.name, qty: i.qty, priceMin: i.priceMin, priceMax: i.priceMax })),
  });
});

// POST /api/orders/payment-proof  { dataUrl } -> stores screenshot, returns its URL.
// Called from the checkout page before the order is placed (online payments only).
router.post('/payment-proof', (req, res) => {
  const limit = rateLimit(`proof:ip:${req.ip}`, { max: 30, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many uploads. Please try again later.' });
  try {
    const url = savePaymentProof(req.body?.dataUrl);
    res.status(201).json({ url });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

const MIN_LEAD_DAYS_NORMAL = 3;
const MIN_LEAD_DAYS_QUICK = 1; // Quick Service items: next-day, ~24hrs from pickup
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PICKUP_HOUR_MIN = '08:00';
const PICKUP_HOUR_MAX = '18:00';

// Earliest allowed delivery date (as YYYY-MM-DD) given a pickup date string.
// leadDays is 3 normally, or 1 when every item in the cart is Quick-Service
// eligible. Pure UTC calendar arithmetic — never touches the server's local
// timezone (mixing local-time parsing with toISOString() silently loses/gains
// a day depending on where the process happens to run).
function minDeliveryDate(pickupDateStr, leadDays = MIN_LEAD_DAYS_NORMAL) {
  const [y, m, d] = pickupDateStr.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d) + leadDays * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

// POST /api/orders  -> create order (requires verified OTP for the phone)
router.post('/', asyncHandler(async (req, res) => {
  const limit = rateLimit(`order-create:ip:${req.ip}`, { max: 15, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many orders placed from this connection. Please try again later.' });

  const body = isPlainObject(req.body) ? req.body : {};
  const { customer, cart = [], addresses, pickup, deliveryDate, payment, memberPhone, redeemCode, notes } = body;

  // Each of these is destructured with no default above (a default only
  // covers `undefined`, not an explicit `null`) — normalise every shape here,
  // once, so nothing downstream can crash reading a property off a bad value.
  const customerObj = isPlainObject(customer) ? customer : {};
  const addressesObj = isPlainObject(addresses) ? addresses : {};
  const pickupObj = isPlainObject(pickup) ? pickup : {};
  const paymentObj = isPlainObject(payment) ? payment : {};
  const cartArr = Array.isArray(cart) ? cart : [];

  // Normalise + cap all free-text fields up front.
  const name = capStr(customerObj.name, 80);
  const phone = capStr(customerObj.phone, 20);
  const email = capStr(customerObj.email, 120);

  // Basic validation
  if (!name || !phone)
    return res.status(400).json({ error: 'Customer name and phone are required.' });
  if (!/^\+977\d{10}$/.test(phone))
    return res.status(400).json({ error: 'Phone must be in +977XXXXXXXXXX format.' });
  if (email && !/^\S+@\S+\.\S+$/.test(email))
    return res.status(400).json({ error: 'Enter a valid email or leave it blank.' });
  if (cartArr.length === 0)
    return res.status(400).json({ error: 'Cart is empty.' });

  const pickupText = capStr(addressesObj.pickup?.text, 300);
  const deliveryText = capStr(addressesObj.delivery?.text, 300);
  if (!pickupText || !deliveryText)
    return res.status(400).json({ error: 'Pickup and delivery addresses are required.' });

  // Pickup is a physical collection run, so it needs a real pin (not just
  // typed text) — and it must fall inside Kathmandu Valley. Delivery has no
  // such restriction: it's priced by zone instead (see totalsFor below).
  const pickupLat = addressesObj.pickup?.lat ?? null;
  const pickupLng = addressesObj.pickup?.lng ?? null;
  if (pickupLat == null || pickupLng == null)
    return res.status(400).json({ error: 'Please drop a pin on the map for your pickup address.' });
  if (!isWithinValley(pickupLat, pickupLng))
    return res.status(400).json({ error: 'Sorry, pickup is only available within Kathmandu Valley (Kathmandu, Bhaktapur, Lalitpur).' });

  // Preferred pickup time: 8am–6pm only (matches the shop's actual working hours).
  const pickupTimeStr = capStr(pickupObj.time, 20);
  if (!/^\d{2}:\d{2}$/.test(pickupTimeStr) || pickupTimeStr < PICKUP_HOUR_MIN || pickupTimeStr > PICKUP_HOUR_MAX)
    return res.status(400).json({ error: `Please choose a pickup time between ${PICKUP_HOUR_MIN} and ${PICKUP_HOUR_MAX}.` });

  const { items, confirmedSubtotal, estimatedSubtotal, hasPending, allQuickService } = priceOrder(cartArr);
  if (items.length === 0) return res.status(400).json({ error: 'No valid items in cart.' });

  // Quick Service and normal-turnaround items can't share an order — the
  // frontend already stops this at add-to-cart time, but never trust that
  // alone (a hand-crafted request could still send a mixed cart).
  if (items.some((i) => i.quickService) && items.some((i) => !i.quickService))
    return res.status(400).json({ error: "Quick Service and normal-turnaround items can't be combined in one order. Please place two separate orders." });

  // Quick Service has a tighter service area than normal pickup/delivery — a
  // 24-hour turnaround needs both legs to be fast, so both pickup and
  // delivery must fall inside the Quick Service zone (or within
  // QUICK_SERVICE_BORDER_BUFFER_KM of its edge). Never trust the client's own
  // zone check alone.
  if (allQuickService) {
    const qDeliveryLat = addressesObj.delivery?.lat ?? null;
    const qDeliveryLng = addressesObj.delivery?.lng ?? null;
    if (qDeliveryLat == null || qDeliveryLng == null)
      return res.status(400).json({ error: 'Please drop a pin on the map for your delivery address to use Quick Service.' });
    if (!isWithinQuickServiceZone(pickupLat, pickupLng))
      return res.status(400).json({ error: "Sorry, Quick Service pickup isn't available at this location — it's outside our fast-service zone. Choose a different pickup spot, or use normal service instead." });
    if (!isWithinQuickServiceZone(qDeliveryLat, qDeliveryLng))
      return res.status(400).json({ error: "Sorry, Quick Service delivery isn't available at this location — it's outside our fast-service zone. Choose a different delivery spot, or use normal service instead." });
  }

  // Delivery date: required, must be a real date at least the minimum lead
  // time after the pickup date — 3 days normally, or 1 (~24hrs) when every
  // item in the cart is Quick Service eligible. Validated server-side, never
  // trusting the client's own minimum.
  const leadDays = allQuickService ? MIN_LEAD_DAYS_QUICK : MIN_LEAD_DAYS_NORMAL;
  const pickupDateStr = capStr(pickupObj.date, 20);
  const deliveryDateStr = capStr(deliveryDate, 20);
  if (!pickupDateStr || !DATE_RE.test(pickupDateStr))
    return res.status(400).json({ error: 'Please choose a valid pickup date.' });
  if (!deliveryDateStr || !DATE_RE.test(deliveryDateStr))
    return res.status(400).json({ error: 'Please choose a delivery date.' });
  const earliest = minDeliveryDate(pickupDateStr, leadDays);
  if (deliveryDateStr < earliest)
    return res.status(400).json({ error: `Delivery date must be at least ${leadDays} day${leadDays > 1 ? 's' : ''} after pickup (earliest: ${earliest}).` });

  // Reliability / block gate
  const existing = db.find('customers', (c) => c.phone === phone);
  if (existing?.blocked)
    return res.status(403).json({ error: 'This phone number is blocked from ordering.' });

  // OTP gate: the phone must have a verified, still-fresh OTP record. Checking
  // `verified` alone isn't enough — that flag has no expiry of its own, so a
  // phone that verified once and then abandoned checkout would stay
  // "verified" indefinitely for any later order. Re-checking expiresAt here
  // (not just inside /otp/verify) closes that window; the record is deleted
  // after a successful order below, so a stale-but-fresh record is also
  // single-use per order, never reusable for a second one.
  const otp = db.find('otps', (o) => o.phone === phone);
  if (!otp?.verified || Date.now() > otp.expiresAt)
    // `code` is machine-readable on purpose: this route returns 403 for two
    // unrelated reasons (a blocked phone, and an unverified/expired OTP), and
    // the checkout page must tell them apart. A customer who has already paid
    // and merely ran out the 5-minute clock gets offered re-verification in
    // place; a blocked number must not be. Matching on the prose message would
    // break the moment the wording changes.
    return res.status(403).json({
      code: 'otp_required',
      error: 'Phone not verified. Complete OTP verification first.',
    });

  const deliveryLoc = { lat: addressesObj.delivery?.lat ?? null, lng: addressesObj.delivery?.lng ?? null };
  const baseTotals = totalsFor(confirmedSubtotal, estimatedSubtotal, deliveryLoc, allQuickService);

  // Payment: the customer chooses how much of the total to pay up front, down
  // to a method-specific floor — never trust the client's math, only that its
  // chosen percent clears the minimum. Computed off the CONFIRMED total only,
  // so this works fine even when the cart has a pending (range-priced) item.
  // COD's floor is 0, so a COD order may legitimately pay nothing up front.
  const method = ['cod', ...ONLINE_METHODS].includes(paymentObj.method) ? paymentObj.method : 'cod';
  const minPercent = method === 'cod' ? COD_MIN_DEPOSIT_PERCENT : ONLINE_MIN_DEPOSIT_PERCENT;
  const requestedPercent = Math.round(Number(paymentObj.depositPercent));
  const depositPercent =
    Number.isFinite(requestedPercent) && requestedPercent >= minPercent && requestedPercent <= 100
      ? requestedPercent
      : minPercent; // default to the minimum if unset/invalid
  // Only a non-zero deposit travels through a channel and leaves a screenshot.
  // On a zero-deposit order both are forced empty rather than merely skipped:
  // a client that sends them anyway must not leave the shop looking at a
  // channel name and a screenshot for money nobody actually sent. An online
  // method can never reach that branch — its floor is above zero.
  const depositRequired = depositPercent > 0;
  let channel = null;
  let proofUrl = '';
  if (depositRequired) {
    channel = ONLINE_METHODS.includes(paymentObj.channel) ? paymentObj.channel : (method !== 'cod' ? method : null);
    if (!channel)
      return res.status(400).json({ error: 'Please choose a payment channel (eSewa, Khalti, or Bank Transfer) for your deposit.' });
    const proofUrlStr = capStr(paymentObj.proofUrl, 120);
    if (!PROOF_URL_RE.test(proofUrlStr))
      return res.status(400).json({ error: 'Please upload your payment screenshot before placing the order.' });
    proofUrl = proofUrlStr;
  }

  // Optional membership phone number: if given, it must belong to a real
  // member — earns Goodwill Points on the item subtotal (never the delivery
  // fee). Identified by phone (what customers actually remember), same as
  // membership login — not the membership ID. Points on pending items use
  // each range's midpoint (the best estimate available) and are awarded now,
  // same as any other order — they aren't revisited once the shop sets the
  // item's real price later.
  const memberPhoneStr = capStr(memberPhone, 20);
  let member = null;
  let pointsEarned = 0;
  if (memberPhoneStr) {
    member = db.find('members', (m) => m.phone === memberPhoneStr);
    if (!member)
      return res.status(400).json({ error: 'No membership found with that phone number. Leave it blank to continue without membership.' });
    pointsEarned = pointsFor(estimatedSubtotal);
  }

  // Optional redeemed-points discount code — must belong to the membership ID
  // above and not have been used yet. Strict here (unlike the quote preview):
  // an invalid/used code fails the whole order rather than silently dropping it.
  const redeemCodeStr = capStr(redeemCode, 12).toUpperCase();
  let redemptionMatch = null;
  let discountNPR = 0;
  if (redeemCodeStr) {
    if (!member) return res.status(400).json({ error: 'Enter your Membership ID to use this discount code.' });
    // Check-then-use, safe only because nothing here awaits between this
    // read and the write further down that marks the code used — node:sqlite
    // is synchronous, so no other request can interleave. Two simultaneous
    // orders redeeming the same code would otherwise both pass this check.
    // If this function ever gains an await before the redemption is marked
    // used, this stops being true.
    redemptionMatch = findValidRedemption(member.membershipId, redeemCodeStr);
    if (!redemptionMatch)
      return res.status(400).json({ error: 'This discount code is invalid, expired, or already used.' });
    discountNPR = Math.min(redemptionMatch.redemption.discountNPR, baseTotals.grandTotal);
  }

  const grandTotal = baseTotals.grandTotal - discountNPR;
  const amountDueNow = Math.round((grandTotal * depositPercent) / 100);
  const totals = { ...baseTotals, discountNPR, grandTotal, hasPending, depositPercent, amountDueNow, amountDueAtDelivery: grandTotal - amountDueNow };

  const custRecord = upsertCustomer({ name, phone, email });
  db.update('customers', (c) => c.phone === phone, {
    totalOrders: (custRecord.totalOrders || 0) + 1,
  });

  // Same synchronous-only guarantee as the redemption check above: the
  // collision check inside generateOrderCode() and nextCounter()'s
  // read-then-increment are each safe only because nothing awaits between
  // them and the insert below.
  const seq = db.nextCounter('order');
  const now = new Date();

  const order = {
    id: generateOrderCode(),
    billNo: `GW-${now.getFullYear()}-${seq}`,
    customer: { name, phone, email },
    items,
    totals,
    addresses: {
      pickup: {
        text: pickupText,
        lat: addressesObj.pickup?.lat ?? null,
        lng: addressesObj.pickup?.lng ?? null,
      },
      delivery: {
        text: deliveryText,
        lat: addressesObj.delivery?.lat ?? null,
        lng: addressesObj.delivery?.lng ?? null,
      },
    },
    pickup: { date: pickupDateStr, time: capStr(pickupObj.time, 20) },
    deliveryDate: deliveryDateStr,
    payment: {
      method,
      channel,
      depositPercent,
      // 'pending' = a deposit screenshot is waiting on the shop's manual
      // check. A zero-deposit order has nothing to check, so it starts
      // 'unpaid' — otherwise it would sit in the admin queue forever looking
      // like an unverified payment, and the delivery screen would warn
      // against handing the order over.
      status: depositRequired ? 'pending' : 'unpaid',
      proofUrl,
    },
    verified: true,
    reliabilityAtOrder: existing?.reliabilityScore ?? 100,
    membershipId: member ? member.membershipId : null,
    pointsEarned,
    discountCode: redemptionMatch ? redeemCodeStr : null,
    notes: capStr(notes, 500),
    status: 'Received',
    statusHistory: [{ status: 'Received', at: now.toISOString() }],
    createdAt: now.toISOString(),
  };

  db.orders.insert(order);

  // Credit the member's points now that the order is committed.
  if (member) {
    db.update('members', (m) => m.membershipId === member.membershipId, {
      points: Math.round(((member.points || 0) + pointsEarned) * 100) / 100,
    });
  }

  // Mark the redeemed discount code as spent so it can't be reused.
  if (redemptionMatch) {
    const updatedRedemptions = redemptionMatch.member.redemptions.map((r) =>
      r.code === redemptionMatch.redemption.code ? { ...r, used: true, usedOrderId: order.id } : r
    );
    db.update('members', (m) => m.membershipId === redemptionMatch.member.membershipId, { redemptions: updatedRedemptions });
  }

  // Consume the OTP so it can't be reused for another order.
  db.remove('otps', (o) => o.phone === phone);

  // Fire notifications (email + WhatsApp). Don't block the response on failures.
  notifyNewOrder(order).catch((e) => console.error('[orders] notify error:', e.message));
  emailCustomerBill(order).catch((e) => console.error('[orders] customer bill email error:', e.message));

  res.status(201).json({ order });
}));

// GET /api/orders/track/:id  -> public tracking by the random Order ID only.
// (Bill numbers are sequential, so matching them here would let anyone enumerate
// every customer's details — hence Order-ID-only lookup.)
router.get('/track/:id', (req, res) => {
  // Rate-limit lookups per IP so the short code can't be brute-force enumerated.
  const limit = rateLimit(`track:ip:${req.ip}`, { max: 40, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many lookups. Please try again in a little while.' });

  const id = req.params.id.trim().toUpperCase();
  const order = db.orders.getById(id);
  if (!order) return res.status(404).json({ error: 'Order not found. Check your Order ID.' });
  res.json(order);
});

// POST /api/orders/mine  { phone } -> the order IDs belonging to a phone
// number, for a customer who has lost their device history (new phone,
// cleared browser) and is not a member.
//
// SECURITY. A phone number is not a secret: people hand it to shops, print it
// on forms, and it is guessable digit by digit. Order IDs ARE secrets — the
// comment on generateOrderCode() above says so, because /track/:id hands over
// a customer's name, address and payment state to whoever holds one. So this
// endpoint, which converts the non-secret into the secrets, is gated on a
// live phone OTP: exactly the proof /orders already demands before letting
// someone book in that number's name. Without that it would be an address-book
// of every customer, searchable by phone number.
//
// It deliberately returns LESS than /track/:id: enough to recognise an order
// (when, what, how much, where it has got to) and its ID. Full detail still
// requires the ID, so a recovery session cannot dump more than the customer
// would see by tracking each order anyway.
router.post('/mine', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const phone = capStr(body.phone, 20);

  // Two limits. Per IP, so one attacker cannot walk a range of numbers from
  // one machine; per phone, so a distributed attempt on ONE number is still
  // capped. Both are cheap compared with the OTP send that must precede a
  // successful call, which is itself rate-limited in routes/otp.js.
  const ipLimit = rateLimit(`mine:ip:${req.ip}`, { max: 20, windowMs: 15 * 60 * 1000 });
  if (!ipLimit.ok) return res.status(429).json({ error: 'Too many lookups. Please try again in a little while.' });
  const phoneLimit = rateLimit(`mine:phone:${phone}`, { max: 10, windowMs: 15 * 60 * 1000 });
  if (!phoneLimit.ok) return res.status(429).json({ error: 'Too many lookups for this number. Try again later.' });

  if (!/^\+977\d{10}$/.test(phone))
    return res.status(400).json({ error: 'Enter a valid Nepal phone (+977 followed by 10 digits).' });

  // The same check /orders makes: verified, and the 5-minute window still
  // open. `verified` is keyed per phone globally, so the window is what stops
  // one verification being reused indefinitely.
  const otp = db.find('otps', (o) => o.phone === phone);
  if (!otp?.verified || Date.now() > otp.expiresAt)
    return res.status(403).json({
      code: 'otp_required',
      error: 'Phone not verified. Complete OTP verification first.',
    });

  const orders = db.orders.getByPhone(phone).slice(0, 50).map((o) => ({
    id: o.id,
    billNo: o.billNo,
    createdAt: o.createdAt,
    status: o.status,
    deliveryDate: o.deliveryDate,
    itemNames: o.items.map((i) => (i.qty > 1 ? `${i.name} \u00d7 ${i.qty}` : i.name)),
    grandTotal: o.totals.grandTotal,
    hasPending: o.totals.hasPending === true,
  }));
  res.json({ orders });
});

// PATCH /api/orders/:id/cancel  { reason? } -> customer self-cancel.
// Public, gated by the Order ID alone — the same trust model /track/:id
// already uses (the ID is the one thing that protects an order, see
// generateOrderCode above). Only while the order hasn't been picked up yet:
// once the shop has the item in hand, a physical/financial process is
// already moving, so cancelling from here would leave that in an unclear
// state — the customer needs to contact the shop directly at that point.
router.patch('/:id/cancel', (req, res) => {
  const limit = rateLimit(`cancel:ip:${req.ip}`, { max: 10, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many attempts. Please try again shortly.' });

  const id = req.params.id.trim().toUpperCase();
  const order = db.orders.getById(id);
  if (!order) return res.status(404).json({ error: 'Order not found. Check your Order ID.' });
  if (order.status === 'Cancelled') return res.status(400).json({ error: 'This order is already cancelled.' });
  if (order.status !== 'Received')
    return res.status(400).json({ error: 'This order has already been picked up, so it can no longer be cancelled here — please contact us directly.' });

  const reason = capStr(req.body?.reason, 300);
  const statusHistory = [...(order.statusHistory || []), { status: 'Cancelled', at: new Date().toISOString(), by: 'customer' }];
  const updated = db.orders.update(order.id, { status: 'Cancelled', statusHistory, cancelReason: reason || null });

  notifyOwnerCancelled(updated, reason).catch((e) => console.error('[orders] cancel notify error:', e.message));

  res.json(updated);
});

export default router;
