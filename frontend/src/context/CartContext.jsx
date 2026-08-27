import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api.js';
import { loadDraft, saveDraft, clearDraft } from '../draft.js';

const CartContext = createContext(null);
const LEGACY_STORAGE_KEY = 'gw_cart';

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    const draft = loadDraft();
    if (draft) return draft.cart || [];
    // One-time migration from the old (pre-draft, never-expiring) cart key —
    // otherwise an existing customer's in-progress cart would silently
    // vanish the moment this ships.
    try {
      const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY));
      if (Array.isArray(legacy) && legacy.length) {
        localStorage.removeItem(LEGACY_STORAGE_KEY);
        return legacy;
      }
    } catch { /* ignore malformed legacy data */ }
    return [];
  });

  useEffect(() => {
    saveDraft({ cart: items });
  }, [items]);

  // Cart lines cache a snapshot of quickService/price from whenever the item
  // was added. Carts saved before those fields existed (or before an admin
  // later changed them) would silently carry stale/missing values — which
  // would let a real Quick Service item hide as "normal" and slip past the
  // mixed-cart check below undetected, or show a stale price. Reconcile
  // against the live catalog once on load so cart data always reflects
  // current truth.
  useEffect(() => {
    let cancelled = false;
    api.getItems().then((catalog) => {
      if (cancelled) return;
      const byId = new Map(catalog.map((c) => [c.id, c]));
      setItems((prev) => {
        let changed = false;
        const next = prev.map((line) => {
          const live = byId.get(line.id);
          if (!live) return line; // no longer in the catalog — leave as-is
          const fresh = {
            quickService: live.quickService === true,
            priceType: live.priceType === 'range' ? 'range' : 'fixed',
            priceNPR: live.priceNPR,
            priceMin: live.priceMin ?? null,
            priceMax: live.priceMax ?? null,
          };
          const stale = Object.keys(fresh).some((k) => line[k] !== fresh[k]);
          if (!stale) return line;
          changed = true;
          return { ...line, ...fresh };
        });
        return changed ? next : prev;
      });
    }).catch(() => {}); // offline/error — leave the cart as-is
    return () => { cancelled = true; };
  }, []);

  // Range-priced items (e.g. Lehenga) carry priceMin/Max instead of a single
  // priceNPR — priceNPR is still set to the range's midpoint (mirroring the
  // catalog item itself) so any code that just reads priceNPR still gets a
  // sensible number for a rough local estimate; the server-side quote is the
  // authoritative total.
  function toCartLine(item, qty) {
    return {
      id: item.id,
      name: item.name,
      unit: item.unit,
      image: item.image,
      qty,
      quickService: item.quickService === true,
      priceType: item.priceType === 'range' ? 'range' : 'fixed',
      priceNPR: item.priceNPR,
      priceMin: item.priceMin ?? null,
      priceMax: item.priceMax ?? null,
    };
  }

  // Quick Service (24hr) and normal-turnaround items can't share one order —
  // the whole order only moves as fast as its slowest item, which would
  // quietly break the 24hr promise. Adding an item of the opposite type to a
  // non-empty cart is refused instead; the caller decides how to handle that
  // (e.g. offer to clear the cart and start over with the new item).
  function add(item, qty = 1) {
    const existing = items.find((i) => i.id === item.id);
    if (!existing) {
      const incomingIsQuick = item.quickService === true;
      const conflicts = items.length > 0 && items.some((i) => i.quickService !== incomingIsQuick);
      if (conflicts) return { ok: false, reason: 'mixed', incomingIsQuick };
    }
    setItems((prev) => {
      const ex = prev.find((i) => i.id === item.id);
      if (ex) return prev.map((i) => (i.id === item.id ? { ...i, qty: i.qty + qty } : i));
      return [...prev, toCartLine(item, qty)];
    });
    return { ok: true };
  }

  function setQty(id, qty) {
    if (qty <= 0) return remove(id);
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, qty } : i)));
  }

  function remove(id) {
    setItems((prev) => prev.filter((i) => i.id !== id));
  }

  // A full reset, not just "empty the cart" — used once a booking actually
  // completes, when nothing about the in-progress draft (step, addresses,
  // payment choice…) should hang around either.
  function clear() {
    clearDraft();
    setItems([]);
  }

  // Convenience wrapper for "Add to Cart" buttons: tries a normal add, and if
  // it's refused for mixing Quick Service with normal items, asks the
  // customer whether to clear the cart and switch instead. Returns true if
  // the item ended up in the cart either way.
  function addOrPromptSwitch(item, qty = 1) {
    const result = add(item, qty);
    if (result.ok) return true;
    if (result.reason === 'mixed') {
      const incomingLabel = result.incomingIsQuick ? 'Quick Service' : 'normal-turnaround';
      const existingLabel = result.incomingIsQuick ? 'normal-turnaround' : 'Quick Service';
      const confirmed = window.confirm(
        `Quick Service and normal orders can't be combined in one order (they run on different timelines).\n\nYour cart currently has ${existingLabel} items. Clear the cart and add this ${incomingLabel} item instead?`
      );
      if (confirmed) {
        // Replace the cart directly rather than clear() + add() — this
        // closure's `items` still holds the pre-clear array until the next
        // render, so a second add() call here would see it as non-empty and
        // reject the very switch the customer just confirmed.
        setItems([toCartLine(item, qty)]);
        return true;
      }
    }
    return false;
  }

  const count = useMemo(() => items.reduce((s, i) => s + i.qty, 0), [items]);
  // Rough local estimate only (range items use their midpoint, via priceNPR —
  // see toCartLine above); the server-side quote is the real number.
  const subtotal = useMemo(() => items.reduce((s, i) => s + i.priceNPR * i.qty, 0), [items]);
  const hasPending = useMemo(() => items.some((i) => i.priceType === 'range'), [items]);
  // null = empty cart, no restriction yet; 'quick' / 'normal' = locked to that
  // type until the cart is cleared (see `add` above).
  const cartType = items.length === 0 ? null : items[0].quickService ? 'quick' : 'normal';
  const FREE_DELIVERY_MIN = 1000;
  // The real fee is priced by distance from the shop (see backend services/geo.js)
  // and isn't known until a delivery address is chosen — null means "not yet known".
  const freeDelivery = subtotal === 0 || subtotal >= FREE_DELIVERY_MIN;
  const deliveryFee = freeDelivery ? 0 : null;
  const grandTotal = subtotal + (deliveryFee || 0);

  return (
    <CartContext.Provider value={{ items, add, addOrPromptSwitch, setQty, remove, clear, count, subtotal, deliveryFee, freeDelivery, grandTotal, FREE_DELIVERY_MIN, cartType, hasPending }}>
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
