// Thin fetch wrapper. In dev, Vite proxies /api -> http://localhost:4000.
const BASE = '/api';

const TOKEN_KEYS = { delivery: 'gw_delivery_token', member: 'gw_member_token', admin: 'gw_admin_token' };
function authHeaders(kind) {
  const key = TOKEN_KEYS[kind] || TOKEN_KEYS.admin;
  const token = localStorage.getItem(key);
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, { method = 'GET', body, auth = false } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth ? authHeaders(auth) : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Carry the HTTP status and any machine-readable code through, so callers
    // can react to a specific failure (e.g. an expired OTP at checkout)
    // instead of string-matching the human-readable message.
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    if (data.code) err.code = data.code;
    throw err;
  }
  return data;
}

export const api = {
  // public
  getItems: () => request('/items'),
  sendOtp: (phone, email, channel) => request('/otp/send', { method: 'POST', body: { phone, email, channel } }),
  verifyOtp: (phone, code) => request('/otp/verify', { method: 'POST', body: { phone, code } }),
  createOrder: (payload) => request('/orders', { method: 'POST', body: payload }),
  trackOrder: (id) => request(`/orders/track/${encodeURIComponent(id)}`),
  // Recovering a lost order history. Gated server-side on a live phone OTP:
  // a phone number alone must never list someone's orders.
  myOrders: (phone) => request('/orders/mine', { method: 'POST', body: { phone } }),
  cancelOrder: (id, reason) => request(`/orders/${encodeURIComponent(id)}/cancel`, { method: 'PATCH', body: { reason } }),
  uploadPaymentProof: (dataUrl) => request('/orders/payment-proof', { method: 'POST', body: { dataUrl } }),
  quoteOrder: (cart, delivery, pickup, membershipId, redeemCode) =>
    request('/orders/quote', { method: 'POST', body: { cart, delivery, pickup, membershipId, redeemCode } }),
  submitInquiry: (body) => request('/contact', { method: 'POST', body }),
  getPaymentQr: () => request('/payment-qr'),

  // admin auth
  login: (username, password) => request('/auth/login', { method: 'POST', body: { username, password } }),
  me: () => request('/auth/me', { auth: true }),

  // admin data
  stats: () => request('/admin/stats', { auth: true }),
  adminOrders: (qs = '') => request(`/admin/orders${qs}`, { auth: true }),
  ordersMap: () => request('/admin/orders/map', { auth: true }),
  setOrderStatus: (id, status) => request(`/admin/orders/${id}/status`, { method: 'PATCH', body: { status }, auth: true }),
  setPaymentStatus: (id, status) => request(`/admin/orders/${id}/payment`, { method: 'PATCH', body: { status }, auth: true }),
  finalizeItemPrice: (id, itemId, finalPriceNPR) => request(`/admin/orders/${id}/finalize-price`, { method: 'PATCH', body: { itemId, finalPriceNPR }, auth: true }),
  adminItems: () => request('/items/all', { auth: true }),
  createItem: (body) => request('/items', { method: 'POST', body, auth: true }),
  updateItem: (id, body) => request(`/items/${id}`, { method: 'PUT', body, auth: true }),
  deleteItem: (id) => request(`/items/${id}`, { method: 'DELETE', auth: true }),
  customers: () => request('/admin/customers', { auth: true }),
  customerDetail: (phone) => request(`/admin/customers/${encodeURIComponent(phone)}`, { auth: true }),
  blockCustomer: (phone, blocked) => request(`/admin/customers/${encodeURIComponent(phone)}/block`, { method: 'PATCH', body: { blocked }, auth: true }),
  adminInquiries: () => request('/admin/inquiries', { auth: true }),
  setInquiryRead: (id, read) => request(`/admin/inquiries/${id}/read`, { method: 'PATCH', body: { read }, auth: true }),
  setPaymentQr: (method, payload) => request(`/payment-qr/${method}`, { method: 'PUT', body: payload, auth: true }),
  deletePaymentQr: (method) => request(`/payment-qr/${method}`, { method: 'DELETE', auth: true }),

  // delivery portal (own token: gw_delivery_token)
  deliveryLogin: (username, password) => request('/auth/login', { method: 'POST', body: { username, password } }),
  deliveryOrders: () => request('/delivery/orders', { auth: 'delivery' }),
  setDeliveryStatus: (id, status) => request(`/delivery/orders/${id}/status`, { method: 'PATCH', body: { status }, auth: 'delivery' }),
  uploadDeliveryPhoto: (dataUrl) => request('/delivery/photo', { method: 'POST', body: { dataUrl }, auth: 'delivery' }),
  addOrderPhoto: (id, photoUrl) => request(`/delivery/orders/${id}/photos`, { method: 'PATCH', body: { photoUrl }, auth: 'delivery' }),
  addOrderSignature: (id, dataUrl) => request(`/delivery/orders/${id}/signature`, { method: 'PATCH', body: { dataUrl }, auth: 'delivery' }),

  // membership (own token: gw_member_token)
  signupMember: (body) => request('/membership/signup', { method: 'POST', body }),
  loginMember: (phone, password) => request('/membership/login', { method: 'POST', body: { phone, password } }),
  forgotPassword: (phone, channel) => request('/membership/forgot-password', { method: 'POST', body: { phone, channel } }),
  verifyForgotPassword: (membershipId, code) => request('/membership/forgot-password/verify', { method: 'POST', body: { membershipId, code } }),
  resetPassword: (membershipId, newPassword) => request('/membership/reset-password', { method: 'POST', body: { membershipId, newPassword } }),
  lookupMembership: (id) => request(`/membership/lookup/${encodeURIComponent(id)}`),
  lookupMembershipByPhone: (phone) => request(`/membership/lookup-by-phone/${encodeURIComponent(phone)}`),
  meMember: () => request('/membership/me', { auth: 'member' }),
  uploadProfileImage: (dataUrl) => request('/membership/profile-image', { method: 'PATCH', body: { dataUrl }, auth: 'member' }),
  redeemPoints: (points) => request('/membership/redeem', { method: 'POST', body: { points }, auth: 'member' }),
};

// Currency: everything is Nepalese Rupees.
export const npr = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN');

// Map picks (MapPicker/Nominatim) store the full reverse-geocoded string, which
// repeats the same place name across ward/municipality/district/province levels.
// For display, collapse it down to "exact location, district, country".
export function shortAddress(text) {
  if (!text) return text;
  const parts = text.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 3) return text;

  const rest = parts.slice();
  const country = rest.pop();
  if (rest.length && /^[\d\s-]+$/.test(rest[rest.length - 1])) rest.pop(); // postcode
  if (rest.length && /province$/i.test(rest[rest.length - 1])) rest.pop(); // province
  const district = rest.length ? rest.pop() : null;

  const exact = parts[0];
  return [exact, district && district !== exact ? district : null, country].filter(Boolean).join(', ');
}

// A same-day-or-overdue flag for a pickup/delivery date, so an order that's
// running out of time stands out in a list instead of looking like any
// other. warnDays extends the heads-up window earlier than today/overdue —
// e.g. warnDays=2 starts flagging two days before the date arrives, so
// "pickup day after tomorrow" already shows an alert today.
export function dueBadge(dateStr, label, warnDays = 0) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(`${dateStr}T00:00:00`);
  const diffDays = Math.round((d - today) / 86400000);
  // `icon` names which icon the caller should draw, rather than baking a
  // glyph into `text`. This file is plain JS with no JSX, and more to the
  // point a data helper should not be choosing pictures — it reports the
  // urgency, the component renders it.
  if (diffDays < 0) return { icon: 'overdue', text: `${label} overdue`, cls: 'bg-red-100 text-red-700 border border-red-300' };
  if (diffDays === 0) return { icon: 'today', text: `${label} today`, cls: 'bg-amber-100 text-amber-700 border border-amber-300' };
  if (diffDays <= warnDays) return { icon: 'soon', text: `${label} in ${diffDays} day${diffDays > 1 ? 's' : ''}`, cls: 'bg-sky-100 text-sky-700 border border-sky-300' };
  return null;
}

export default api;
