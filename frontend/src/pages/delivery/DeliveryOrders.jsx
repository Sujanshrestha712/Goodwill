import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import api, { npr, dueBadge } from '../../api.js';
import { fileToCompressedDataUrl } from '../../utils/image.js';
import StatusBadge, { DueBadge } from '../../components/StatusBadge.jsx';
import {
  PickupIcon, InProgressIcon, DeliveryIcon, SuccessIcon, ErrorIcon, PackageIcon,
  CashIcon, WarningIcon, LocationIcon, QuickServiceIcon, DateIcon, PhotoIcon,
  SignatureIcon, CelebrateIcon, MapIcon,
} from '../../components/Icons.jsx';
import SignaturePad from '../../components/SignaturePad.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

// Google Maps directions link to a pin the customer set.
const mapsUrl = (loc) =>
  loc && loc.lat != null && loc.lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`
    : null;

// Five clear groups so the delivery guy always knows where an order stands —
// Cancelled gets its own tab (not lumped into any other group) so a
// cancelled order can never be confused with one that's still active.
const GROUPS = [
  { id: 'pickup', label: 'To Pick Up', Icon: PickupIcon, statuses: ['Received'] },
  { id: 'progress', label: 'In Progress', Icon: InProgressIcon, statuses: ['Picked Up', 'In Progress'] },
  { id: 'deliver', label: 'To Be Delivered', Icon: DeliveryIcon, statuses: ['Ready', 'Out for Delivery'] },
  { id: 'delivered', label: 'Delivered', Icon: SuccessIcon, statuses: ['Delivered'] },
  { id: 'cancelled', label: 'Cancelled', Icon: ErrorIcon, statuses: ['Cancelled'] },
];
const groupOf = (status) => GROUPS.find((g) => g.statuses.includes(status))?.id || 'progress';

// Mixed quick/normal carts are blocked at checkout, so every item on a given
// order always shares the same quickService flag — safe to read it off the
// first item and treat the whole order as one or the other.
const isQuickOrder = (o) => o.items.length > 0 && o.items.every((i) => i.quickService);

// Which address field matters for route grouping in each group tab — pickup
// orders cluster by where they're picked up from, delivery orders by where
// they're going. The other tabs (at the facility / already done) have
// nothing left to navigate to, so they're never clustered.
const ROUTE_FIELD = { pickup: 'pickup', deliver: 'delivery' };

// ~0.02° is roughly 2.2km in the Kathmandu valley — tight enough that a
// cluster is a genuine short hop, loose enough to catch nearby streets in
// the same neighborhood. Plain grid rounding (not real geo-clustering) is
// good enough here: the goal is "skip the obvious criss-crossing," not a
// perfectly optimized route.
const ROUTE_GRID = 0.02;
function routeKey(loc) {
  if (!loc || loc.lat == null || loc.lng == null) return null;
  return `${Math.round(loc.lat / ROUTE_GRID)},${Math.round(loc.lng / ROUTE_GRID)}`;
}

// A human-readable stand-in for the grid key above. Unlike shortAddress()
// (which collapses to "exact spot, district" for a clean bill), a route
// heading needs the middle locality/suburb segment — the district is too
// broad to tell routes apart and the exact spot is too narrow to name a
// cluster of several nearby addresses.
function routeLabel(text) {
  const parts = (text || '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts[1] || parts[0] || 'this area';
}

// Buckets orders into same-area clusters by grid cell. Real clusters (2+
// orders sharing a cell) sort to the front so the biggest time-savers show
// up first; unpinned or one-off orders fall back to a flat "Other" list.
function clusterByRoute(list, which) {
  const groups = new Map();
  for (const o of list) {
    const key = routeKey(o.addresses[which]);
    if (!groups.has(key)) groups.set(key, { key, label: routeLabel(o.addresses[which]?.text), orders: [] });
    groups.get(key).orders.push(o);
  }
  const all = [...groups.values()];
  const clusters = all.filter((g) => g.key && g.orders.length > 1).sort((a, b) => b.orders.length - a.orders.length);
  const singles = all.filter((g) => !g.key || g.orders.length === 1).flatMap((g) => g.orders);
  return { clusters, singles };
}

// Which action the delivery person can take next, given the order status.
function nextAction(status) {
  if (status === 'Received') return { to: 'Picked Up', label: 'Mark Picked Up', Icon: SuccessIcon, cls: 'btn-blue' };
  if (status === 'Ready') return { to: 'Out for Delivery', label: 'Out for Delivery', Icon: DeliveryIcon, cls: 'btn-primary' };
  if (status === 'Out for Delivery') return { to: 'Delivered', label: 'Mark Delivered', Icon: PackageIcon, cls: 'btn-primary' };
  return null; // Picked Up / In Progress -> waiting on the facility
}

// Out for Delivery is the moment this matters most: is there cash to collect,
// or was this already paid online? Spelled out so there's no guessing at the door.
// What the delivery person collects is totals.amountDueAtDelivery, never the
// full grandTotal — part of it may already have been paid as a deposit.
// Falls back to the full amount for legacy orders placed before deposits
// existed.
//
// A Cash on Delivery order can have no deposit at all, which is normal and
// must NOT read as "payment unconfirmed": there was no payment to confirm,
// and the whole amount is simply collected at the door. Only an order that
// does have a deposit can have one the shop hasn't verified yet.
function paymentNote(o) {
  const channel = (o.payment.channel || o.payment.method).toUpperCase();
  const due = o.totals.amountDueAtDelivery ?? o.totals.grandTotal;
  if ((o.totals.amountDueNow ?? 0) <= 0)
    return due > 0
      ? { Icon: CashIcon, text: `Collect ${npr(due)} in cash — no deposit was taken on this order`, cls: 'bg-amber-50 text-amber-800 border border-amber-200' }
      : { Icon: SuccessIcon, text: 'Nothing to collect', cls: 'bg-green-50 text-green-700 border border-green-200' };
  if (o.payment.status !== 'paid')
    return { Icon: WarningIcon, text: `Deposit not yet confirmed (${channel}) — check with the shop before handing over`, cls: 'bg-red-50 text-red-700 border border-red-200' };
  if (due <= 0)
    return { Icon: SuccessIcon, text: `Fully paid (${o.payment.depositPercent ?? 100}% via ${channel}) — nothing to collect`, cls: 'bg-green-50 text-green-700 border border-green-200' };
  return { Icon: CashIcon, text: `Collect ${npr(due)} balance — ${o.payment.depositPercent ?? 0}% deposit already paid via ${channel}`, cls: 'bg-amber-50 text-amber-800 border border-amber-200' };
}

function NavBtn({ label, loc }) {
  const url = mapsUrl(loc);
  if (!url) return <span className="btn-ghost !py-2 text-sm opacity-50 cursor-not-allowed" title="No map pin set">{label} (no pin)</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="btn-outline !py-2 text-sm inline-flex items-center gap-1.5"><LocationIcon size={14} /> {label}</a>
  );
}

function OrderCard({ o, idx, group, open, onToggle, action, busy, onAct, onUploadPhoto, onConfirmDelivery }) {
  const quick = isQuickOrder(o);
  const pickupDue = group === 'pickup' ? dueBadge(o.pickup.date, 'Pickup', 2) : null;
  const deliveryDue = (group === 'progress' || group === 'deliver') ? dueBadge(o.deliveryDate, 'Delivery') : null;
  const outForDelivery = o.status === 'Out for Delivery';
  const payNote = outForDelivery ? paymentNote(o) : null;

  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState(null);
  async function handlePhotoSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    if (!file.type.startsWith('image/')) return setPhotoError('Please select an image file.');
    setPhotoError(''); setPhotoUploading(true);
    try {
      await onUploadPhoto(o, file);
    } catch (err) {
      setPhotoError(err.message || 'Upload failed. Please try again.');
    } finally {
      setPhotoUploading(false);
    }
  }

  return (
    <motion.div layout className={`card overflow-hidden ${quick ? 'border-l-4 border-accent-500' : ''}`}>
      {/* Row */}
      <button onClick={onToggle} className="w-full text-left p-4 flex items-center gap-4 hover:bg-slate-50">
        <div className="grid place-items-center w-11 h-11 rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-white font-display font-bold shrink-0">{idx}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-extrabold text-brand-800">#{o.id}</span>
            <StatusBadge status={o.status} />
            {quick && <span className="badge bg-accent-100 text-accent-700 border border-accent-300 font-bold inline-flex items-center gap-1"><QuickServiceIcon size={11} className="fill-current" /> Quick</span>}
            {pickupDue && <DueBadge due={pickupDue} />}
            {deliveryDue && <DueBadge due={deliveryDue} />}
          </div>
          <div className="text-sm font-bold text-slate-800 truncate">{o.customer.name} · {o.customer.phone}</div>
          <div className="text-xs text-slate-400 truncate"><LocationIcon size={12} className="mr-1" />{o.addresses.delivery.text}</div>
          {payNote && <div className={`mt-1.5 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold ${payNote.cls}`}><payNote.Icon size={13} /> {payNote.text}</div>}
        </div>
        <div className="text-right shrink-0">
          <div className="font-bold text-slate-800">{npr(o.totals.grandTotal)}</div>
          <div className="text-xs text-slate-400">{o.payment.method.toUpperCase()}</div>
        </div>
      </button>

      {/* Detail */}
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-slate-100">
            <div className="p-4 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="font-semibold text-slate-600 mb-1">Items</div>
                  {o.items.map((i) => <div key={i.id} className="text-slate-600">{i.name} × {i.qty}</div>)}
                  <div className="mt-2 text-slate-600">
                    <span className="font-semibold text-slate-600">Payment: </span>
                    {o.payment.method.toUpperCase()} ({o.payment.status})
                  </div>
                </div>
                <div className="space-y-2">
                  <div>
                    <div className="font-semibold text-slate-600">Pickup</div>
                    <div className="text-slate-600">{o.addresses.pickup.text}</div>
                    <div className="text-xs text-slate-400"><DateIcon size={12} className="mr-1" />{o.pickup.date} {o.pickup.time}</div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-600">Delivery</div>
                    <div className="text-slate-600">{o.addresses.delivery.text}</div>
                    <div className="text-xs text-slate-400"><DateIcon size={12} className="mr-1" />Requested: {o.deliveryDate}</div>
                  </div>
                </div>
              </div>

              {payNote && <div className={`rounded-lg px-3 py-2 text-sm font-semibold flex items-center gap-2 ${payNote.cls}`}><payNote.Icon size={15} /> {payNote.text}</div>}

              {/* Navigate buttons */}
              <div className="flex flex-wrap gap-2">
                <NavBtn label="Navigate to Pickup" loc={o.addresses.pickup} />
                <NavBtn label="Navigate to Delivery" loc={o.addresses.delivery} />
              </div>

              {/* Condition photos — e.g. proof of pre-existing damage found at
                  pickup, or the item's state at delivery. Optional; the shop
                  and customer both see whatever gets attached here. */}
              <div>
                <div className="text-sm font-semibold text-slate-600 mb-1.5">
                  <PhotoIcon size={14} /> Condition Photos <span className="text-xs font-normal text-slate-400">(optional — for damage or anything worth noting)</span>
                </div>
                {o.photos?.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-2">
                    {o.photos.map((p, i) => (
                      <a key={i} href={p.url} target="_blank" rel="noreferrer">
                        <img src={p.url} alt="Condition photo" className="w-16 h-16 object-cover rounded-lg border border-slate-200" />
                      </a>
                    ))}
                  </div>
                )}
                <label className={`btn-outline !py-2 text-sm inline-block cursor-pointer ${photoUploading ? 'opacity-60 pointer-events-none' : ''}`}>
                  {photoUploading ? 'Uploading…' : <span className="inline-flex items-center gap-1.5"><PhotoIcon size={14} /> Add Photo</span>}
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhotoSelect} disabled={photoUploading} />
                </label>
                {photoError && <div className="text-xs text-red-600 mt-1">{photoError}</div>}
              </div>

              {/* Signature — captured right before marking Delivered (proof of
                  delivery); shown read-only afterward. */}
              {action?.to === 'Delivered' && (
                <div>
                  <div className="text-sm font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5"><SignatureIcon size={14} /> Customer Signature</div>
                  <SignaturePad onChange={setSignatureDataUrl} className="max-w-sm" />
                </div>
              )}
              {o.signature && (
                <div>
                  <div className="text-sm font-semibold text-slate-600 mb-1.5 flex items-center gap-1.5"><SignatureIcon size={14} /> Customer Signature</div>
                  <a href={o.signature.url} target="_blank" rel="noreferrer">
                    <img src={o.signature.url} alt="Customer signature" className="h-20 bg-white rounded-lg border border-slate-200" />
                  </a>
                </div>
              )}

              {/* Action */}
              <div className="pt-1">
                {action?.to === 'Delivered' ? (
                  <button onClick={() => onConfirmDelivery(o, signatureDataUrl)} disabled={busy || !signatureDataUrl} className={`${action.cls} w-full sm:w-auto inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed`}>
                    {busy ? 'Updating…' : signatureDataUrl ? <><action.Icon size={15} /> {action.label}</> : 'Get signature to confirm delivery'}
                  </button>
                ) : action ? (
                  <button onClick={() => onAct(o, action.to)} disabled={busy} className={`${action.cls} w-full sm:w-auto inline-flex items-center justify-center gap-2`}>
                    {busy ? 'Updating…' : <><action.Icon size={15} /> {action.label}</>}
                  </button>
                ) : o.status === 'Delivered' ? (
                  <div className="text-sm text-green-600 bg-green-50 rounded-lg px-3 py-2 flex items-center gap-2"><SuccessIcon size={15} /> Delivered — all done!</div>
                ) : o.status === 'Cancelled' ? (
                  <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                    <ErrorIcon size={15} className="mr-1.5" />Cancelled{o.cancelReason ? ` — ${o.cancelReason}` : ''}
                  </div>
                ) : (
                  <div className="text-sm text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
                    <InProgressIcon size={15} className="mr-1.5" />At facility — waiting for the shop to mark it <b>Ready</b>.
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export default function DeliveryOrders() {
  useDocumentTitle('Delivery Queue');
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [activeGroup, setActiveGroup] = useState('pickup');

  async function load() {
    setError('');
    try {
      setOrders(await api.deliveryOrders());
    } catch (e) {
      setError(e.message);
      if (/401|token/i.test(e.message)) navigate('/delivery/login');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line

  async function act(order, status) {
    setBusyId(order.id);
    try {
      const updated = await api.setDeliveryStatus(order.id, status);
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: updated.status } : o)));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  // Completing a delivery captures the customer's signature first, then
  // marks the order Delivered — one action from the driver's side, two calls
  // under the hood so a failed signature save doesn't silently skip proof.
  async function confirmDelivery(order, signatureDataUrl) {
    setBusyId(order.id);
    try {
      const withSignature = await api.addOrderSignature(order.id, signatureDataUrl);
      const updated = await api.setDeliveryStatus(order.id, 'Delivered');
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, status: updated.status, signature: withSignature.signature } : o)));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function uploadPhoto(order, file) {
    const dataUrl = await fileToCompressedDataUrl(file);
    const { url } = await api.uploadDeliveryPhoto(dataUrl);
    const updated = await api.addOrderPhoto(order.id, url);
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, photos: updated.photos } : o)));
  }

  function logout() {
    localStorage.removeItem('gw_delivery_token');
    localStorage.removeItem('gw_delivery_user');
    navigate('/delivery/login');
  }

  const counts = Object.fromEntries(GROUPS.map((g) => [g.id, orders.filter((o) => groupOf(o.status) === g.id).length]));
  const visible = orders.filter((o) => groupOf(o.status) === activeGroup);
  const quickVisible = visible.filter(isQuickOrder);
  const normalVisible = visible.filter((o) => !isQuickOrder(o));

  // Quick Service stays a flat, unclustered list — it's already sorted to the
  // top for time-priority, and usually too small a set for routing to matter.
  // Standard orders get grouped by route so the driver can clear one
  // neighborhood before moving to the next instead of roaming order-by-order.
  const routeField = ROUTE_FIELD[activeGroup];
  const normalRoutes = routeField ? clusterByRoute(normalVisible, routeField) : null;
  const normalOrdered = normalRoutes ? [...normalRoutes.clusters.flatMap((c) => c.orders), ...normalRoutes.singles] : normalVisible;
  const normalIdx = new Map(normalOrdered.map((o, i) => [o.id, i + 1]));

  function renderCard(o, idx) {
    return (
      <OrderCard
        key={o.id}
        o={o}
        idx={idx}
        group={activeGroup}
        open={expanded === o.id}
        onToggle={() => setExpanded(expanded === o.id ? null : o.id)}
        action={nextAction(o.status)}
        busy={busyId === o.id}
        onAct={act}
        onUploadPhoto={uploadPhoto}
        onConfirmDelivery={confirmDelivery}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Top bar */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-brand-800 to-brand-950 text-white">
        <div className="section flex items-center justify-between h-16">
          <div className="flex items-center gap-2 font-display font-extrabold text-lg min-w-0">
            <span className="grid place-items-center w-9 h-9 rounded-xl bg-gradient-to-br from-accent-400 to-accent-600 shadow-glow shrink-0"><DeliveryIcon size={18} /></span>
            <span className="truncate">Goodwill Delivery</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={load} className="glass-dark rounded-lg px-3 py-1.5 text-sm hover:bg-white/20">↻ Refresh</button>
            <button onClick={logout} className="glass-dark rounded-lg px-3 py-1.5 text-sm hover:bg-white/20">Logout</button>
          </div>
        </div>
      </header>

      <div className="section py-6">
        {/* Group tabs */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2 mb-5">
          {GROUPS.map((g) => (
            <button
              key={g.id}
              onClick={() => setActiveGroup(g.id)}
              className={`whitespace-nowrap flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold transition ${
                activeGroup === g.id
                  ? 'bg-gradient-to-r from-brand-600 to-brand-800 text-white shadow-glow-blue'
                  : 'bg-white text-slate-600 border border-slate-200 hover:border-brand-400'
              }`}
            >
              <g.Icon size={14} /> {g.label}
              <span className={`grid place-items-center w-5 h-5 rounded-full text-xs ${activeGroup === g.id ? 'bg-white/25' : 'bg-slate-100'}`}>{counts[g.id]}</span>
            </button>
          ))}
        </div>

        {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{error}</div>}

        {loading ? (
          <div className="text-center py-16 text-slate-400">Loading queue…</div>
        ) : visible.length === 0 ? (
          <div className="card p-12 text-center text-slate-400"><CelebrateIcon size={28} strokeWidth={1.4} className="mx-auto mb-2 text-slate-300" />Nothing in this group right now.</div>
        ) : (
          <div className="space-y-6">
            {quickVisible.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2.5 px-1">
                  <QuickServiceIcon size={18} className="animate-bolt-shake text-accent-500 fill-current" />
                  <h2 className="font-display font-extrabold text-accent-700">Quick Service</h2>
                  <span className="text-xs text-slate-400">24-hour turnaround — handle these first</span>
                </div>
                <div className="space-y-3">
                  {quickVisible.map((o, i) => renderCard(o, i + 1))}
                </div>
              </div>
            )}
            {normalVisible.length > 0 && (
              <div>
                {quickVisible.length > 0 && (
                  <div className="flex items-center gap-2 mb-2.5 px-1">
                    <h2 className="font-display font-extrabold text-slate-600">Standard</h2>
                  </div>
                )}
                {normalRoutes ? (
                  <div className="space-y-5">
                    {normalRoutes.clusters.map((c) => (
                      <div key={c.key}>
                        <div className="flex items-center gap-2 mb-2 px-1">
                          <MapIcon size={14} />
                          <h3 className="font-semibold text-sm text-brand-700">Same route: {c.label}</h3>
                          <span className="badge bg-brand-50 text-brand-700 border border-brand-200">{c.orders.length} stops</span>
                        </div>
                        <div className="space-y-3">
                          {c.orders.map((o) => renderCard(o, normalIdx.get(o.id)))}
                        </div>
                      </div>
                    ))}
                    {normalRoutes.singles.length > 0 && (
                      <div>
                        {normalRoutes.clusters.length > 0 && (
                          <div className="flex items-center gap-2 mb-2 px-1">
                            <h3 className="font-semibold text-sm text-slate-500">Other stops</h3>
                          </div>
                        )}
                        <div className="space-y-3">
                          {normalRoutes.singles.map((o) => renderCard(o, normalIdx.get(o.id)))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {normalVisible.map((o, i) => renderCard(o, i + 1))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
