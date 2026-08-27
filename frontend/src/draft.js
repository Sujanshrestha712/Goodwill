// Temporary "booking draft" persistence for the checkout flow — lets a
// customer refresh or navigate away mid-checkout without losing their cart,
// pickup/delivery details, and step, but only for a limited window (so a
// months-old half-filled draft never resurfaces and silently reuses stale
// pricing/dates). The 8-hour clock starts at the first save and is never
// extended by later saves or reloads — only expiry or a successful order
// (clearDraft) resets it.
const DRAFT_KEY = 'gw_booking_draft';
const DRAFT_TTL_MS = 8 * 60 * 60 * 1000;

export function loadDraft() {
  let raw;
  try {
    raw = JSON.parse(localStorage.getItem(DRAFT_KEY));
  } catch {
    raw = null;
  }
  if (!raw || !raw.createdAt) return null;
  if (Date.now() - new Date(raw.createdAt).getTime() > DRAFT_TTL_MS) {
    localStorage.removeItem(DRAFT_KEY);
    return null;
  }
  return raw;
}

export function saveDraft(partial) {
  const existing = loadDraft();
  const createdAt = existing?.createdAt || new Date().toISOString();
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...existing, ...partial, createdAt }));
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}
