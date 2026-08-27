import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from '../context/CartContext.jsx';
import api, { npr } from '../api.js';
import { loadDraft, saveDraft } from '../draft.js';
import { fileToCompressedDataUrl } from '../utils/image.js';
import MapPicker from '../components/MapPicker.jsx';
import PhoneInput from '../components/PhoneInput.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import NepaliDateInput from '../components/NepaliDateInput.jsx';
import { ADToBS } from 'bikram-sambat-js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const STEPS = ['Details', 'Review', 'Verify & Pay'];
const emptyLoc = { text: '', lat: null, lng: null };
const MIN_LEAD_DAYS_NORMAL = 3;
const PICKUP_HOUR_MIN = '08:00';
const PICKUP_HOUR_MAX = '18:00';

// Earliest allowed delivery date (YYYY-MM-DD) given a pickup date string.
// leadDays is 3 normally, or 1 once the live quote confirms every cart item
// is Quick Service eligible. Pure UTC calendar arithmetic so it matches the
// backend exactly regardless of the customer's browser timezone (must agree
// with orders.js on the server).
function minDeliveryDate(pickupDateStr, leadDays = MIN_LEAD_DAYS_NORMAL) {
  if (!pickupDateStr) return '';
  const [y, m, d] = pickupDateStr.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d) + leadDays * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

// Display-only AD -> BS conversion — every date stays AD under the hood for
// comparisons/storage (minDeliveryDate above, the backend, etc.); this is
// just so a date mentioned in helper text matches the Nepali calendar the
// customer is actually picking from, instead of showing them a raw AD date
// they'd have to mentally convert.
function toBS(adDateStr) {
  if (!adDateStr) return '';
  try {
    return ADToBS(adDateStr);
  } catch {
    return adDateStr;
  }
}

// Must match backend/routes/orders.js's COD_MIN_DEPOSIT_PERCENT / ONLINE_MIN_DEPOSIT_PERCENT.
const COD_MIN_DEPOSIT_PERCENT = 25;
const ONLINE_MIN_DEPOSIT_PERCENT = 30;

const PAYMENT_METHODS = [
  { id: 'cod', label: 'Cash on Delivery', desc: `${COD_MIN_DEPOSIT_PERCENT}%+ deposit now, rest in cash at delivery`, icon: '💵' },
  { id: 'esewa', label: 'eSewa', desc: 'Scan the QR and upload your payment screenshot', icon: '🟢' },
  { id: 'khalti', label: 'Khalti', desc: 'Scan the QR and upload your payment screenshot', icon: '🟣' },
  { id: 'bank', label: 'Bank Transfer', desc: 'Transfer to our account and upload your payment screenshot', icon: '🏦' },
];
const PAYMENT_LABELS = { esewa: 'eSewa', khalti: 'Khalti', bank: 'Bank Transfer' };
// Fallback QR images (used until the admin uploads real ones from the Payment QR page).
const DEFAULT_QR_IMAGES = { esewa: '/qr/esewa.svg', khalti: '/qr/khalti.svg' };

// Any deposit amount from `min` up to full payment, in 5% steps — shared by
// the COD and online-payment branches below (they differ only in `min`).
function DepositSlider({ min, percent, onChange }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range" min={min} max={100} step={5} value={percent}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Deposit percentage"
        className="flex-1 accent-brand-700"
      />
      <span className="w-14 text-right font-bold text-brand-700">{percent}%</span>
    </div>
  );
}

export default function Checkout() {
  useDocumentTitle('Checkout');
  const { items, subtotal, freeDelivery, count, clear, FREE_DELIVERY_MIN, hasPending: cartHasPending } = useCart();
  const navigate = useNavigate();

  // Restore an in-progress booking (if any, and if it hasn't expired) so a
  // refresh or an accidental navigation-away doesn't throw away everything
  // the customer already filled in. Deliberately excludes OTP/payment-proof
  // state — those must always be freshly re-established, never silently
  // restored as still-valid after a gap (see the OTP/proof state below).
  const draft = loadDraft();

  const [step, setStep] = useState(() => draft?.step ?? 0);
  const [form, setForm] = useState(() => draft?.form ?? {
    name: '', phone: '+977', email: '',
    pickupDate: '', pickupTime: '10:00', deliveryDate: '',
  });
  const [pickup, setPickup] = useState(() => draft?.pickup ?? emptyLoc);
  const [delivery, setDelivery] = useState(() => draft?.delivery ?? emptyLoc);
  const [sameAddress, setSameAddress] = useState(() => draft?.sameAddress ?? true);
  const [payment, setPayment] = useState(() => draft?.payment ?? 'cod');
  const [notes, setNotes] = useState(() => draft?.notes ?? '');

  // Every order needs a real deposit now, of any amount the customer likes
  // down to a method-specific floor (COD_MIN_DEPOSIT_PERCENT /
  // ONLINE_MIN_DEPOSIT_PERCENT) — COD still separately picks which channel
  // the deposit itself goes through. depositChannel tracks which QR/account
  // is actually shown; depositPercent resets to a sane default whenever the
  // top-level payment choice changes.
  const [depositChannel, setDepositChannel] = useState(() => draft?.depositChannel ?? 'esewa');
  const [depositPercent, setDepositPercent] = useState(() => draft?.depositPercent ?? COD_MIN_DEPOSIT_PERCENT);
  // Skip the very first run — otherwise this would immediately stomp a
  // restored depositPercent/depositChannel back to the payment-derived
  // default before the customer ever touches anything.
  const paymentMounted = useRef(false);
  useEffect(() => {
    if (!paymentMounted.current) { paymentMounted.current = true; return; }
    setDepositPercent(payment === 'cod' ? COD_MIN_DEPOSIT_PERCENT : 100);
    if (payment !== 'cod') setDepositChannel(payment);
  }, [payment]);

  // Admin-uploaded eSewa/Khalti QR codes; falls back to the bundled placeholders
  // until the admin sets real ones from the Payment QR admin page. Bank transfer
  // details (account info + optional QR) come from the same endpoint.
  const [qrImages, setQrImages] = useState(DEFAULT_QR_IMAGES);
  const [bankInfo, setBankInfo] = useState(null);
  useEffect(() => {
    api.getPaymentQr()
      .then((res) => {
        setQrImages({ esewa: res.esewa || DEFAULT_QR_IMAGES.esewa, khalti: res.khalti || DEFAULT_QR_IMAGES.khalti });
        setBankInfo(res.bank?.bankName ? res.bank : null);
      })
      .catch(() => {}); // keep placeholders if the lookup fails
  }, []);

  // Membership (optional): entering the phone number registered as a member
  // earns Goodwill Points on this order. Looked up live so we can greet the
  // customer / catch typos before they submit.
  const [memberPhone, setMemberPhone] = useState(() => draft?.memberPhone ?? '+977');
  const [membershipName, setMembershipName] = useState('');
  const [membershipChecking, setMembershipChecking] = useState(false);
  const [membershipError, setMembershipError] = useState('');

  // "Already a member?" — logging in here (real password, not just typing a
  // phone number) autofills name/phone/email so a returning member doesn't
  // retype their details every order. Deliberately NOT a bare phone-number
  // lookup: that would let anyone see another member's saved name/email just
  // by knowing their number. Never persisted/restored from the draft —
  // re-authenticate each visit, same as otpVerified elsewhere in this file.
  const [memberLoginOpen, setMemberLoginOpen] = useState(false);
  const [memberLoginPhone, setMemberLoginPhone] = useState('+977');
  const [memberLoginPassword, setMemberLoginPassword] = useState('');
  const [memberLoginBusy, setMemberLoginBusy] = useState(false);
  const [memberLoginError, setMemberLoginError] = useState('');
  const [loggedInMember, setLoggedInMember] = useState(null);

  async function submitMemberLogin(e) {
    e.preventDefault();
    setMemberLoginBusy(true); setMemberLoginError('');
    try {
      const { member } = await api.loginMember(memberLoginPhone, memberLoginPassword);
      setForm((f) => ({ ...f, name: member.name, phone: member.phone, email: member.email || f.email }));
      setMemberPhone(member.phone);
      setLoggedInMember(member);
      setMemberLoginOpen(false);
      setMemberLoginPassword('');
    } catch (err) {
      setMemberLoginError(err.message);
    } finally {
      setMemberLoginBusy(false);
    }
  }

  // A discount redeemed on the membership dashboard auto-applies here — the
  // dashboard stores it and redirects the member straight to checkout.
  const [pendingDiscount, setPendingDiscount] = useState(() => {
    try { return JSON.parse(localStorage.getItem('gw_pending_discount')) || null; } catch { return null; }
  });
  useEffect(() => {
    if (pendingDiscount?.phone) setMemberPhone(pendingDiscount.phone);
  }, []); // eslint-disable-line

  // Keep the draft's 8-hour clock alive across refreshes/navigation without
  // ever resetting it — saveDraft always preserves the original createdAt.
  // OTP verification and the payment-proof upload are deliberately excluded
  // (see state declarations above): those must always be freshly redone.
  useEffect(() => {
    saveDraft({ step, form, pickup, delivery, sameAddress, payment, depositChannel, depositPercent, notes, memberPhone });
  }, [step, form, pickup, delivery, sameAddress, payment, depositChannel, depositPercent, notes, memberPhone]);

  // Live-priced total (subtotal + distance-based delivery fee, minus any
  // applied discount). The delivery fee depends on distance from the shop, so
  // it's only known once an address with a map pin is set — fetched from the
  // server, never computed on the client, and re-fetched whenever the cart,
  // delivery address, or discount changes.
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  // OTP state
  const [otpChannel, setOtpChannel] = useState('sms'); // 'sms' | 'email'
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [devCode, setDevCode] = useState('');

  // Online-payment screenshot state
  const [proofUrl, setProofUrl] = useState('');
  const [proofPreview, setProofPreview] = useState('');
  const [uploading, setUploading] = useState(false);

  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState('');
  const [busy, setBusy] = useState(false);

  // Refs so a missing/invalid field can be scrolled to and focused.
  const nameRef = useRef(null);
  const phoneRef = useRef(null);
  const emailRef = useRef(null);
  const dateRef = useRef(null);
  const pickupTimeRef = useRef(null);
  const deliveryDateRef = useRef(null);
  const pickupRef = useRef(null);
  const deliveryRef = useRef(null);

  // Quick Service (24hr) shortens the minimum lead time from 3 days to 1, but
  // only once the live quote confirms every cart item actually qualifies —
  // never assume it client-side, the server is the source of truth.
  const minLeadDays = quote?.minLeadDays ?? MIN_LEAD_DAYS_NORMAL;
  const minDelivery = minDeliveryDate(form.pickupDate, minLeadDays);

  // If the pickup date (or the minimum lead time itself, e.g. the quote just
  // resolved) changes such that the chosen delivery date is now too early,
  // clear the stale delivery date.
  useEffect(() => {
    if (form.deliveryDate && minDelivery && form.deliveryDate < minDelivery) {
      setForm((f) => ({ ...f, deliveryDate: '' }));
    }
  }, [form.pickupDate, minDelivery]); // eslint-disable-line

  const hasPending = quote ? quote.hasPending : cartHasPending;
  // Every order now needs a deposit screenshot + a resolved quote (the
  // deposit amount is computed off the quote's confirmed total) — this works
  // fine even when the cart has a pending item, since the deposit is only
  // ever a % of the confirmed portion, never the undetermined part.
  const canPlace = otpVerified && !!proofUrl && !!quote && !busy && !quote?.mixedCart;

  useEffect(() => {
    if (count === 0) navigate('/services');
  }, [count]);

  // Defensive only — normal add-to-cart already refuses to mix Quick Service
  // with normal items, so this should be unreachable. If it ever happens
  // (e.g. a cart saved before that check existed), send them to fix it on
  // the cart page rather than trying to resolve it here.
  useEffect(() => {
    if (quote?.mixedCart) navigate('/cart');
  }, [quote?.mixedCart]); // eslint-disable-line

  // Switching payment method/channel/deposit amount invalidates any
  // previously uploaded screenshot — it was proof of a different payment.
  useEffect(() => {
    setProofUrl('');
    setProofPreview('');
  }, [payment, depositChannel, depositPercent]);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (error) { setError(''); setErrorField(''); }
  };
  const effectiveDelivery = sameAddress ? pickup : delivery;

  // Re-fetch the live, distance-priced (and discount-adjusted) total whenever
  // the cart, delivery pin, pickup pin, or discount changes (debounced so
  // dragging a map pin doesn't spam requests). Also returns the real minimum
  // lead time (Quick Service or not) and whether the pickup pin is inside
  // Kathmandu Valley.
  useEffect(() => {
    if (count === 0) return;
    setQuoteLoading(true);
    const t = setTimeout(async () => {
      try {
        const cartForApi = items.map((i) => ({ id: i.id, qty: i.qty }));
        const q = await api.quoteOrder(
          cartForApi,
          { lat: effectiveDelivery.lat, lng: effectiveDelivery.lng },
          { lat: pickup.lat, lng: pickup.lng },
          pendingDiscount?.membershipId,
          pendingDiscount?.code
        );
        setQuote(q);
      } catch {
        setQuote(null); // fall back to the cart-only estimate below
      } finally {
        setQuoteLoading(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [items, effectiveDelivery.lat, effectiveDelivery.lng, pickup.lat, pickup.lng, count, pendingDiscount]);

  // Live totals: prefer the server quote (accounts for distance + discount);
  // fall back to a cart-only estimate (subtotal, and FREE if already over the
  // threshold) while the quote is loading or unavailable. When the cart has a
  // pending (range-priced) item there's no definite grand total — only the
  // confirmed (fixed-price) portion is real; the rest is priced at delivery.
  const liveConfirmedSubtotal = quote?.confirmedSubtotal ?? (cartHasPending ? null : subtotal);
  const livePendingItems = quote?.pendingItems ?? [];
  const liveFreeDelivery = quote ? quote.freeDelivery : freeDelivery;
  const liveDeliveryFee = quote ? quote.deliveryFee : (freeDelivery ? 0 : null);
  const liveDiscountNPR = quote?.discountNPR ?? 0;
  // The confirmed (fixed-price-only) portion — always a real number once the
  // quote resolves, pending items or not.
  const liveConfirmedTotal = quote ? quote.grandTotal : (cartHasPending ? null : (freeDelivery ? subtotal : null));
  // Deposit split: computed off the confirmed total only, so this is always
  // available once the quote resolves — pending items or not. amountDueNow
  // is what the QR/screenshot section actually asks for; amountDueAtDelivery
  // is the cash balance the delivery person collects (COD's 75%, or whatever
  // "half" left unpaid — grows further if a pending item gets priced later).
  const liveAmountDueNow = liveConfirmedTotal != null ? Math.round((liveConfirmedTotal * depositPercent) / 100) : null;
  const liveAmountDueAtDelivery = liveConfirmedTotal != null ? liveConfirmedTotal - liveAmountDueNow : null;

  // Debounced live lookup so we can greet a returning member / catch typos
  // before they submit — the backend re-validates authoritatively regardless.
  // Only fires once a full 10-digit number is entered (no point 404-ing on
  // every partial digit while they're still typing).
  useEffect(() => {
    setMembershipError('');
    setMembershipName('');
    if (memberPhone.length < 14) { setMembershipChecking(false); return; }
    setMembershipChecking(true);
    const t = setTimeout(async () => {
      try {
        const { name } = await api.lookupMembershipByPhone(memberPhone);
        setMembershipName(name);
      } catch {
        setMembershipError('No membership found with that phone number.');
      } finally {
        setMembershipChecking(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [memberPhone]);

  // Red highlight helper for the offending input.
  const ringFor = (f) => (errorField === f ? ' ring-2 ring-red-400 border-red-400' : '');

  function clearFieldError(f) {
    if (errorField === f) { setError(''); setErrorField(''); }
  }

  function focusField(field) {
    const el = { name: nameRef, phone: phoneRef, email: emailRef, pickupDate: dateRef, pickupTime: pickupTimeRef, deliveryDate: deliveryDateRef, pickup: pickupRef, delivery: deliveryRef }[field]?.current;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (typeof el.focus === 'function') {
      try { el.focus({ preventScroll: true }); } catch { el.focus(); }
    }
  }

  function validateDetails() {
    if (!form.name.trim()) return { field: 'name', message: 'Please enter your full name.' };
    if (!/^\+977\d{10}$/.test(form.phone)) return { field: 'phone', message: 'Enter a valid Nepal phone: +977 followed by 10 digits.' };
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) return { field: 'email', message: 'Enter a valid email or leave it blank.' };
    if (!pickup.text) return { field: 'pickup', message: 'Please set a pickup address (type it or drop a pin).' };
    if (pickup.lat == null || pickup.lng == null)
      return { field: 'pickup', message: 'Please drop a pin on the map for your pickup address (typing an address alone isn’t enough — we need the exact spot).' };
    if (quote?.pickupInValley === false)
      return { field: 'pickup', message: 'Sorry, pickup is only available within Kathmandu Valley (Kathmandu, Bhaktapur, Lalitpur).' };
    if (quote?.pickupInQuickZone === false)
      return { field: 'pickup', message: "Sorry, Quick Service pickup isn't available at this location — it's outside our fast-service zone. Choose a different pickup spot, or use normal service instead." };
    if (!sameAddress && !delivery.text) return { field: 'delivery', message: 'Please set a delivery address.' };
    if (quote?.deliveryInQuickZone === false)
      return { field: 'delivery', message: "Sorry, Quick Service delivery isn't available at this location — it's outside our fast-service zone. Choose a different delivery spot, or use normal service instead." };
    if (!form.pickupDate) return { field: 'pickupDate', message: 'Please choose a preferred pickup date.' };
    if (form.pickupTime < PICKUP_HOUR_MIN || form.pickupTime > PICKUP_HOUR_MAX)
      return { field: 'pickupTime', message: `Please choose a pickup time between ${PICKUP_HOUR_MIN} and ${PICKUP_HOUR_MAX}.` };
    if (!form.deliveryDate) return { field: 'deliveryDate', message: 'Please choose a delivery date.' };
    if (form.deliveryDate < minDeliveryDate(form.pickupDate, minLeadDays))
      return { field: 'deliveryDate', message: `Delivery date must be at least ${minLeadDays} day${minLeadDays > 1 ? 's' : ''} after pickup.` };
    return null;
  }

  function goReview() {
    const err = validateDetails();
    if (err) {
      setError(err.message);
      setErrorField(err.field);
      focusField(err.field);
      return;
    }
    setError('');
    setErrorField('');
    setStep(1);
  }

  async function sendOtp() {
    if (otpChannel === 'email' && !/^\S+@\S+\.\S+$/.test(form.email)) {
      return setError('Enter a valid email above to receive the OTP by email.');
    }
    setError(''); setBusy(true);
    try {
      const res = await api.sendOtp(form.phone, form.email, otpChannel);
      setOtpSent(true);
      if (res.devCode) setDevCode(res.devCode); // mock mode convenience
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    setError(''); setBusy(true);
    try {
      await api.verifyOtp(form.phone, otpCode);
      setOtpVerified(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function onProofSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    if (!file.type.startsWith('image/')) return setError('Please select an image file (PNG/JPG).');
    setError(''); setUploading(true); setProofUrl('');
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      setProofPreview(dataUrl);
      const { url } = await api.uploadPaymentProof(dataUrl);
      setProofUrl(url);
    } catch (err) {
      setProofPreview('');
      setError(err.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function placeOrder() {
    if (!proofUrl) return setError('Please upload your payment screenshot first.');
    const memPhone = memberPhone.length === 14 ? memberPhone : '';
    if (memPhone && membershipError) return setError('Fix or clear the membership phone number before placing your order.');
    setError(''); setBusy(true);
    try {
      const payload = {
        customer: { name: form.name, phone: form.phone, email: form.email },
        cart: items.map((i) => ({ id: i.id, qty: i.qty })),
        addresses: { pickup, delivery: effectiveDelivery },
        pickup: { date: form.pickupDate, time: form.pickupTime },
        deliveryDate: form.deliveryDate,
        payment: { method: payment, channel: depositChannel, depositPercent, proofUrl },
        notes: notes || undefined,
        memberPhone: memPhone || undefined,
        redeemCode: pendingDiscount?.code || undefined,
      };
      const { order } = await api.createOrder(payload);
      localStorage.removeItem('gw_pending_discount');
      clear();
      navigate(`/invoice/${order.id}`, { state: { justPlaced: true } });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="section pt-8 pb-12 max-w-4xl">
      <h1 className="text-3xl font-extrabold mb-2">Checkout</h1>

      {/* Stepper */}
      <div className="flex items-center gap-2 mb-8">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2 flex-1 min-w-0">
            <div className={`w-8 h-8 rounded-full grid place-items-center text-sm font-bold shrink-0 ${
              i < step ? 'bg-green-500 text-white' : i === step ? 'bg-brand-700 text-white' : 'bg-slate-200 text-slate-500'
            }`}>
              {i < step ? '✓' : i + 1}
            </div>
            <span className={`text-sm font-medium truncate ${i === step ? 'text-brand-700' : 'text-slate-400'}`}>{s}</span>
            {i < STEPS.length - 1 && <div className={`flex-1 h-0.5 ${i < step ? 'bg-green-500' : 'bg-slate-200'}`} />}
          </div>
        ))}
      </div>

      {error && <div className="mb-5 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">{error}</div>}

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <AnimatePresence mode="wait">
            {/* STEP 1: DETAILS */}
            {step === 0 && (
              <motion.form onSubmit={(e) => { e.preventDefault(); goReview(); }} key="details" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <div className="card p-6 space-y-4">
                  <h2 className="font-bold text-lg">Your Details</h2>

                  {loggedInMember ? (
                    <p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">
                      ✅ Logged in as <b>{loggedInMember.name}</b> ({loggedInMember.membershipId}) — {loggedInMember.points} points. Details filled in below.
                    </p>
                  ) : memberLoginOpen ? (
                    <div className="rounded-xl bg-brand-50 px-3 py-3 space-y-2.5">
                      <p className="text-sm text-brand-700 font-medium">Log in to autofill your details</p>
                      <PhoneInput aria-label="Membership phone number" value={memberLoginPhone} onChange={(e) => setMemberLoginPhone(e.target.value)} />
                      <PasswordInput
                        aria-label="Membership password" placeholder="Password" value={memberLoginPassword}
                        onChange={(e) => setMemberLoginPassword(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') submitMemberLogin(e); }}
                      />
                      {memberLoginError && <p className="text-xs text-red-600">{memberLoginError}</p>}
                      <div className="flex items-center gap-3">
                        <button type="button" onClick={submitMemberLogin} disabled={memberLoginBusy} className="btn-blue !py-2 text-sm">
                          {memberLoginBusy ? 'Logging in…' : 'Log In'}
                        </button>
                        <button type="button" onClick={() => { setMemberLoginOpen(false); setMemberLoginError(''); }} className="text-sm text-slate-400 hover:underline">
                          Cancel
                        </button>
                      </div>
                      <p className="text-xs text-brand-600">
                        Not a member yet? <Link to="/membership/signup" className="font-medium hover:underline">Become a member</Link>
                      </p>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setMemberLoginOpen(true)} className="text-sm text-brand-700 font-medium hover:underline">
                      🎖️ Already a member? Log in to autofill your details
                    </button>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div><label htmlFor="co-name" className="label">Full name *</label><input id="co-name" ref={nameRef} className={`input${ringFor('name')}`} value={form.name} onChange={set('name')} placeholder="Ram Bahadur" /></div>
                    <div><label htmlFor="co-phone" className="label">Phone (Nepal) *</label><PhoneInput id="co-phone" ref={phoneRef} className={ringFor('phone')} value={form.phone} onChange={set('phone')} /></div>
                  </div>
                  <div><label htmlFor="co-email" className="label">Email (optional)</label><input id="co-email" ref={emailRef} className={`input${ringFor('email')}`} value={form.email} onChange={set('email')} placeholder="you@example.com" /></div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div><label className="label">Preferred pickup date *<NepaliDateInput ref={dateRef} className={`input${ringFor('pickupDate')}`} value={form.pickupDate} onChange={set('pickupDate')} /></label></div>
                    <div>
                      <label className="label" htmlFor="co-pickup-time">Preferred pickup time</label>
                      <input
                        id="co-pickup-time" ref={pickupTimeRef} type="time" className={`input${ringFor('pickupTime')}`}
                        value={form.pickupTime} onChange={set('pickupTime')}
                        min={PICKUP_HOUR_MIN} max={PICKUP_HOUR_MAX}
                      />
                      <p className="mt-1.5 text-xs text-slate-400">Between {PICKUP_HOUR_MIN} and {PICKUP_HOUR_MAX} only.</p>
                    </div>
                  </div>
                  {quote?.quickServiceEligible && (
                    <div className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-accent-50 to-orange-50 border border-accent-200 px-4 py-2.5 text-sm font-semibold text-accent-700">
                      ⚡ This order qualifies for Quick Service — next-day delivery available!
                    </div>
                  )}
                  <div>
                    <label className="label">When do you want your item delivered? *
                    <NepaliDateInput
                      ref={deliveryDateRef} className={`input${ringFor('deliveryDate')}`}
                      value={form.deliveryDate} onChange={set('deliveryDate')}
                      disabled={!form.pickupDate} placeholder="Pick a pickup date first"
                    /></label>
                    <p className="mt-1.5 text-xs text-slate-400">
                      {form.pickupDate
                        ? `Choose ${toBS(minDelivery)} or later — minimum ${minLeadDays} day${minLeadDays > 1 ? 's' : ''} after pickup${quote?.quickServiceEligible ? ' (Quick Service)' : ''}.`
                        : 'Pick a pickup date first.'}
                    </p>
                  </div>
                </div>

                <div ref={pickupRef} tabIndex={-1} className={`card p-6 space-y-4 outline-none scroll-mt-24${errorField === 'pickup' ? ' ring-2 ring-red-400' : ''}`}>
                  <h2 className="font-bold text-lg">📍 Pickup Location</h2>
                  <p className="text-xs text-slate-400 -mt-2">We collect laundry ourselves, so pickup is only available within Kathmandu Valley (Kathmandu, Bhaktapur, Lalitpur).</p>
                  <MapPicker label="Pickup address" value={pickup} onChange={(v) => { setPickup(v); clearFieldError('pickup'); }} />
                  {quote?.pickupInValley === false && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
                      ⚠️ This pin looks outside Kathmandu Valley. Sorry, we can't send someone to pick up from here — please choose a pickup point within Kathmandu, Bhaktapur or Lalitpur.
                    </div>
                  )}
                  {quote?.pickupInQuickZone === false && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
                      ⚡⚠️ This pin is outside our Quick Service zone. Quick Service needs pickup inside the fast-service area (or within 1km of it) — choose a different spot, or switch to normal service.
                    </div>
                  )}
                </div>

                <div ref={deliveryRef} tabIndex={-1} className={`card p-6 space-y-4 outline-none scroll-mt-24${errorField === 'delivery' ? ' ring-2 ring-red-400' : ''}`}>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input type="checkbox" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="w-4 h-4 accent-brand-700" />
                    Delivery address is the same as pickup
                  </label>
                  <p className="text-xs text-slate-400">Delivery is available anywhere in Nepal — priced by distance within the valley, a flat fee beyond it.</p>
                  {!sameAddress && <MapPicker label="Delivery address" value={delivery} onChange={(v) => { setDelivery(v); clearFieldError('delivery'); }} />}
                  {quote?.deliveryInQuickZone === false && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
                      ⚡⚠️ This pin is outside our Quick Service zone. Quick Service needs delivery inside the fast-service area (or within 1km of it) — choose a different spot, or switch to normal service.
                    </div>
                  )}
                </div>

                {/* Free-delivery messaging */}
                {liveFreeDelivery ? (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 px-4 py-3 text-sm font-semibold text-green-700">
                    <span className="text-lg">🎉</span> You've unlocked FREE delivery!
                  </motion.div>
                ) : (
                  <div className="flex items-start gap-2 rounded-xl bg-gradient-to-r from-accent-50 to-orange-50 border border-accent-200 px-4 py-3 text-sm font-medium text-accent-700">
                    <span className="text-lg leading-none mt-0.5">🚚</span>
                    <span>
                      {subtotal > 0
                        ? <>
                            You're {npr(FREE_DELIVERY_MIN - subtotal)} away from <b>FREE delivery</b> — keep shopping!
                            <span className="block mt-1 text-xs font-normal text-accent-700/70">Otherwise it's priced by distance from our shop.</span>
                          </>
                        : <>Orders above {npr(FREE_DELIVERY_MIN)} get <b>FREE delivery</b>!</>}
                    </span>
                  </div>
                )}

                {/* Applied membership discount, if the customer just redeemed points on their dashboard */}
                {pendingDiscount && (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                    className="flex items-center justify-between gap-2 rounded-xl bg-gradient-to-r from-brand-50 to-accent-50 border border-brand-200 px-4 py-3 text-sm">
                    <span className="font-medium text-brand-700">🎉 Discount applied: <b>-{npr(pendingDiscount.discountNPR)}</b> (code {pendingDiscount.code})</span>
                    <button
                      type="button"
                      onClick={() => { localStorage.removeItem('gw_pending_discount'); setPendingDiscount(null); }}
                      className="text-xs text-slate-400 hover:text-red-500"
                    >
                      Remove
                    </button>
                  </motion.div>
                )}

                {/* Membership (optional) */}
                <div className="card p-6 space-y-3">
                  <h2 className="font-bold text-lg">🎖️ Membership <span className="text-sm font-normal text-slate-400">(optional)</span></h2>
                  <PhoneInput aria-label="Membership phone number" value={memberPhone} onChange={(e) => setMemberPhone(e.target.value)} />
                  <p className="text-xs text-slate-400 -mt-1">Keep your membership phone number for earning Goodwill Points.</p>
                  {membershipChecking ? (
                    <p className="text-xs text-slate-400">Checking…</p>
                  ) : membershipName ? (
                    <p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">
                      ✅ Welcome back, <b>{membershipName}</b>! You'll earn Goodwill Points on this order.
                    </p>
                  ) : membershipError ? (
                    <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">❌ {membershipError} Leave it blank to continue without membership.</p>
                  ) : (
                    <p className="text-xs text-slate-500">
                      You're not a member yet.{' '}
                      <Link to="/membership/signup" className="text-brand-700 font-medium hover:underline">Become a member</Link> to earn Goodwill Points.
                    </p>
                  )}
                </div>

                <div className="card p-6 space-y-3">
                  <h2 className="font-bold text-lg">Payment Method</h2>
                  {hasPending && (
                    <p className="text-xs text-accent-700 bg-accent-50 rounded-lg px-3 py-2">
                      ⚠️ Your order has an item priced at delivery — the deposit below is calculated on the confirmed items only; the rest is added to your balance due at delivery once it's priced.
                    </p>
                  )}
                  {PAYMENT_METHODS.filter((p) => p.id !== 'bank' || bankInfo).map((p) => (
                    <label key={p.id} className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition ${payment === p.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                      <input type="radio" name="pay" checked={payment === p.id} onChange={() => setPayment(p.id)} className="accent-brand-700" />
                      <span className="text-xl">{p.icon}</span>
                      <span className="flex-1"><span className="font-semibold block">{p.label}</span><span className="text-xs text-slate-500">{p.desc}</span></span>
                    </label>
                  ))}

                  {payment === 'cod' ? (
                    <div className="rounded-xl bg-brand-50 px-3 py-3 text-sm space-y-3">
                      <p className="text-brand-700 font-medium">How much would you like to pay now to confirm your booking?</p>
                      <DepositSlider min={COD_MIN_DEPOSIT_PERCENT} percent={depositPercent} onChange={setDepositPercent} />
                      <p className="text-brand-700">
                        {liveConfirmedTotal != null && <><b>{npr(liveAmountDueNow)}</b> now, <b>{npr(liveAmountDueAtDelivery)}</b> in cash at delivery</>}
                        {' '}(minimum {COD_MIN_DEPOSIT_PERCENT}%).
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {['esewa', 'khalti', 'bank'].filter((c) => c !== 'bank' || bankInfo).map((c) => (
                          <button key={c} type="button" onClick={() => setDepositChannel(c)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold border-2 transition ${depositChannel === c ? 'border-brand-600 bg-white text-brand-700' : 'border-transparent bg-white/70 text-brand-600 hover:border-brand-300'}`}>
                            {PAYMENT_LABELS[c]}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-brand-600">
                        You'll scan the {PAYMENT_LABELS[depositChannel]} {depositChannel === 'bank' ? 'account details' : 'QR'} and upload a screenshot in the final step.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-brand-50 px-3 py-3 text-sm space-y-3">
                      <p className="text-brand-700 font-medium">How much would you like to pay now via {PAYMENT_LABELS[payment]}?</p>
                      <DepositSlider min={ONLINE_MIN_DEPOSIT_PERCENT} percent={depositPercent} onChange={setDepositPercent} />
                      <p className="text-xs text-brand-600">
                        {depositPercent === 100
                          ? "You'll pay the full amount now — nothing due at delivery."
                          : `You'll pay ${liveAmountDueNow != null ? npr(liveAmountDueNow) : 'this'} now and the remaining ${liveAmountDueAtDelivery != null ? npr(liveAmountDueAtDelivery) : 'balance'} in cash at delivery (minimum ${ONLINE_MIN_DEPOSIT_PERCENT}%).`}
                      </p>
                    </div>
                  )}
                </div>

                <div className="card p-6 space-y-2">
                  <h2 className="font-bold text-lg">
                    Anything we should know? <span className="text-xs font-normal text-slate-400">(optional)</span>
                  </h2>
                  <textarea
                    aria-label="Anything we should know? (optional)"
                    className="input min-h-[80px] resize-y"
                    maxLength={500}
                    placeholder="E.g. a stain to watch for, a care instruction, a gate code…"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <button type="submit" className="btn-primary w-full">Review Order →</button>
              </motion.form>
            )}

            {/* STEP 2: REVIEW */}
            {step === 1 && (
              <motion.div key="review" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <div className="card p-6">
                  <h2 className="font-bold text-lg mb-4">Please confirm your order</h2>
                  <div className="divide-y">
                    {items.map((i) => (
                      <div key={i.id} className="py-2 flex justify-between text-sm">
                        <span>{i.name} × {i.qty}</span>
                        {i.priceType === 'range' ? (
                          <span className="font-medium text-accent-600">{npr(i.priceMin)}–{npr(i.priceMax)} <span className="text-xs font-normal text-slate-400">(at delivery)</span></span>
                        ) : (
                          <span className="font-medium">{npr(i.priceNPR * i.qty)}</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 pt-3 border-t space-y-1 text-sm">
                    <div className="flex justify-between"><span className="text-slate-500">{hasPending ? 'Confirmed subtotal' : 'Subtotal'}</span><span>{liveConfirmedSubtotal != null ? npr(liveConfirmedSubtotal) : '—'}</span></div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Delivery</span>
                      <span>{liveFreeDelivery ? 'FREE' : liveDeliveryFee != null ? npr(liveDeliveryFee) : 'Calculating…'}</span>
                    </div>
                    {liveDiscountNPR > 0 && (
                      <div className="flex justify-between text-green-600"><span>Membership discount</span><span>-{npr(liveDiscountNPR)}</span></div>
                    )}
                    <div className="flex justify-between font-extrabold text-base">
                      <span>{hasPending ? 'Confirmed Total' : 'Total'}</span>
                      <span className="text-accent-600">{liveConfirmedTotal != null ? npr(liveConfirmedTotal) : 'Calculating…'}</span>
                    </div>
                  </div>
                  {hasPending && (
                    <div className="mt-3 rounded-lg bg-accent-50 border border-accent-200 text-accent-700 px-3 py-2.5 text-sm">
                      ⚠️ {livePendingItems.map((p) => p.name).join(', ')} price{livePendingItems.length > 1 ? 's are' : ' is'} to be decided based on the nature and size of the item at time of delivery, in addition to {liveConfirmedTotal != null ? npr(liveConfirmedTotal) : 'the above'}. Cash on Delivery only for this order.
                    </div>
                  )}
                </div>
                <div className="card p-6 text-sm space-y-2">
                  <div><span className="text-slate-500">Customer:</span> <b>{form.name}</b> · {form.phone}</div>
                  <div><span className="text-slate-500">Pickup:</span> {pickup.text}</div>
                  <div><span className="text-slate-500">Delivery:</span> {effectiveDelivery.text}</div>
                  <div><span className="text-slate-500">Pickup time:</span> {form.pickupDate} at {form.pickupTime}</div>
                  <div><span className="text-slate-500">Delivery date:</span> {form.deliveryDate}</div>
                  <div>
                    <span className="text-slate-500">Payment:</span> {payment.toUpperCase()} — {depositPercent}% via {PAYMENT_LABELS[depositChannel]} now
                    {liveAmountDueNow != null && <> ({npr(liveAmountDueNow)})</>}
                    {liveAmountDueAtDelivery > 0 && <>, {liveAmountDueAtDelivery != null ? npr(liveAmountDueAtDelivery) : 'the rest'} cash at delivery</>}
                  </div>
                  {notes && <div><span className="text-slate-500">Notes:</span> {notes}</div>}
                  {membershipName && <div><span className="text-slate-500">Membership:</span> {membershipName} ({memberPhone})</div>}
                  {liveDiscountNPR > 0 && <div className="text-green-600 font-medium">🎉 You saved {npr(liveDiscountNPR)} with your Goodwill Points discount!</div>}
                </div>
                <div className="flex gap-3">
                  <button onClick={() => setStep(0)} className="btn-ghost flex-1">← Edit</button>
                  <button onClick={() => setStep(2)} className="btn-primary flex-1">Confirm & Verify Phone →</button>
                </div>
              </motion.div>
            )}

            {/* STEP 3: OTP + PAY + PLACE */}
            {step === 2 && (
              <motion.div key="verify" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <div className="card p-6">
                  <h2 className="font-bold text-lg mb-1">Verify your phone number</h2>
                  <p className="text-sm text-slate-500 mb-3">
                    We'll send a 6-digit code to confirm your order and prevent fake bookings.
                  </p>

                  {!otpVerified && !otpSent && (
                    <div className="flex gap-2 mb-4">
                      {[
                        { id: 'sms', label: '📱 Text me (SMS)', hint: form.phone },
                        { id: 'email', label: '📧 Email me', hint: form.email || 'Enter your email above' },
                      ].map((c) => (
                        <label key={c.id} className={`flex-1 min-w-0 flex flex-col gap-0.5 rounded-xl border-2 px-3 py-2.5 cursor-pointer transition ${otpChannel === c.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                          <span className="flex items-center gap-2 text-sm font-semibold">
                            <input type="radio" name="otpChannel" checked={otpChannel === c.id} onChange={() => setOtpChannel(c.id)} className="accent-brand-700" />
                            {c.label}
                          </span>
                          <span className="text-xs text-slate-500 pl-6 truncate">{c.hint}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {!otpVerified ? (
                    <>
                      {!otpSent ? (
                        <button onClick={sendOtp} disabled={busy} className="btn-blue w-full">{busy ? 'Sending…' : `Send OTP via ${otpChannel === 'email' ? 'Email' : 'SMS'}`}</button>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-xs text-slate-500">
                            Code sent via {otpChannel === 'email' ? 'email to' : 'SMS to'} <b>{otpChannel === 'email' ? form.email : form.phone}</b>.
                          </p>
                          {devCode && (
                            <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 text-xs">
                              🔧 Dev/mock mode — your code is <b>{devCode}</b>.
                            </div>
                          )}
                          <input
                            aria-label="Verification code"
                            className="input text-center text-2xl tracking-[0.5em] font-bold" maxLength={6}
                            placeholder="••••••" value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                          />
                          <div className="flex gap-2">
                            <button onClick={verifyOtp} disabled={busy || otpCode.length !== 6} className="btn-primary flex-1">{busy ? 'Verifying…' : 'Verify Code'}</button>
                            <button onClick={sendOtp} disabled={busy} className="btn-ghost">Resend</button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="rounded-xl bg-green-50 border border-green-200 text-green-700 px-4 py-3 flex items-center gap-2">
                      <span className="text-xl">✅</span> Phone verified! Now complete your payment below.
                    </div>
                  )}
                </div>

                {/* Deposit payment: show QR/account details + require a screenshot. Every
                    method needs this now — COD just deposits a smaller %. */}
                {otpVerified && (
                  <div className="card p-6 space-y-4">
                    <div>
                      <h2 className="font-bold text-lg">Pay {liveAmountDueNow != null ? npr(liveAmountDueNow) : '…'} via {PAYMENT_LABELS[depositChannel]}</h2>
                      <p className="text-sm text-slate-500">
                        {depositChannel === 'bank'
                          ? 'Transfer the exact amount to our account below, then upload a screenshot of the successful transfer.'
                          : `Scan the QR with your ${PAYMENT_LABELS[depositChannel]} app, pay the exact amount, then upload a screenshot of the successful payment.`}
                        {' '}
                        {payment === 'cod' || depositPercent < 100
                          ? `The remaining ${liveAmountDueAtDelivery != null ? npr(liveAmountDueAtDelivery) : 'balance'} is paid in cash at delivery.`
                          : "You're paying in full — nothing due at delivery."}
                      </p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-5 items-start">
                      {depositChannel === 'bank' ? (
                        <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 space-y-3">
                          {bankInfo?.url && (
                            <img src={bankInfo.url} alt="Bank payment QR" className="w-40 h-auto mx-auto" />
                          )}
                          <div className="text-sm space-y-1">
                            <div><span className="text-slate-500">Bank:</span> <b>{bankInfo?.bankName}</b></div>
                            <div><span className="text-slate-500">Account name:</span> <b>{bankInfo?.accountName}</b></div>
                            <div><span className="text-slate-500">Account no:</span> <b className="font-mono">{bankInfo?.accountNumber}</b></div>
                            {bankInfo?.branch && <div><span className="text-slate-500">Branch:</span> {bankInfo.branch}</div>}
                          </div>
                          <div className="text-center text-sm font-semibold border-t border-slate-200 pt-2">
                            Amount to pay: <span className="text-accent-600">{liveAmountDueNow != null ? npr(liveAmountDueNow) : 'Calculating…'}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border-2 border-dashed border-slate-200 p-4 grid place-items-center">
                          <img src={qrImages[depositChannel]} alt={`${depositChannel} payment QR`} className="w-52 h-auto" />
                          <div className="mt-2 text-center text-sm font-semibold">
                            Amount to pay: <span className="text-accent-600">{liveAmountDueNow != null ? npr(liveAmountDueNow) : 'Calculating…'}</span>
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        <div className="text-sm font-semibold">Upload payment screenshot *</div>
                        {!proofPreview ? (
                          <label className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 hover:border-brand-500 cursor-pointer p-6 text-center transition ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                            <span className="text-3xl">🧾</span>
                            <span className="text-sm text-slate-500">{uploading ? 'Uploading…' : 'Tap to choose a screenshot'}</span>
                            <span className="text-xs text-slate-400">PNG or JPG, up to 3 MB</span>
                            <input type="file" accept="image/*" className="hidden" onChange={onProofSelect} disabled={uploading} />
                          </label>
                        ) : (
                          <div className="space-y-2">
                            <div className="relative rounded-2xl overflow-hidden border border-slate-200">
                              <img src={proofPreview} alt="Payment screenshot preview" className="w-full max-h-56 object-contain bg-slate-50" />
                              {proofUrl && (
                                <span className="absolute top-2 right-2 badge bg-green-100 text-green-700">✓ Uploaded</span>
                              )}
                              {uploading && (
                                <span className="absolute inset-0 grid place-items-center bg-white/60 text-sm font-medium">Uploading…</span>
                              )}
                            </div>
                            <label className="text-sm text-brand-700 font-medium hover:underline cursor-pointer">
                              Change screenshot
                              <input type="file" accept="image/*" className="hidden" onChange={onProofSelect} disabled={uploading} />
                            </label>
                          </div>
                        )}
                        <p className="text-xs text-slate-400">Your payment is confirmed by our shop after we verify this screenshot.</p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex gap-3">
                  <button onClick={() => setStep(1)} className="btn-ghost flex-1">← Back</button>
                  <button onClick={placeOrder} disabled={!canPlace} className="btn-primary flex-1">
                    {busy ? 'Placing order…' : payment === 'cod' ? 'Submit Deposit & Place Order' : 'Submit Payment & Place Order'}
                  </button>
                </div>
                {otpVerified && !proofUrl && (
                  <p className="text-center text-xs text-slate-400 -mt-2">Upload your payment screenshot to enable this button.</p>
                )}
                {otpVerified && proofUrl && !quote && (
                  <p className="text-center text-xs text-slate-400 -mt-2">Calculating your total…</p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Summary sidebar */}
        <div className="card p-6 h-fit sticky top-20">
          <h2 className="font-bold mb-3">Order Total</h2>
          {liveFreeDelivery && (
            <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-green-50 border border-green-200 px-2.5 py-1.5 text-xs font-semibold text-green-700">
              🎉 FREE delivery unlocked!
            </div>
          )}
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">{hasPending ? 'Confirmed items' : `Items (${count})`}</span><span>{liveConfirmedSubtotal != null ? npr(liveConfirmedSubtotal) : '—'}</span></div>
            <div className="flex justify-between">
              <span className="text-slate-500">Delivery</span>
              <span>{liveFreeDelivery ? 'FREE' : liveDeliveryFee != null ? npr(liveDeliveryFee) : (quoteLoading ? 'Calculating…' : 'By distance')}</span>
            </div>
            {liveDiscountNPR > 0 && (
              <div className="flex justify-between text-green-600 font-medium"><span>Discount</span><span>-{npr(liveDiscountNPR)}</span></div>
            )}
            <div className="border-t pt-2 flex justify-between font-extrabold text-lg">
              <span>{hasPending ? 'Confirmed Total' : 'Total'}</span>
              <span className="text-accent-600">{liveConfirmedTotal != null ? npr(liveConfirmedTotal) : '—'}</span>
            </div>
            <div className="border-t pt-1.5 flex justify-between text-brand-700 font-semibold">
              <span>Pay now ({depositPercent}%)</span>
              <span>{liveAmountDueNow != null ? npr(liveAmountDueNow) : '—'}</span>
            </div>
            {liveAmountDueAtDelivery > 0 && (
              <div className="flex justify-between text-slate-500">
                <span>Due at delivery</span>
                <span>{npr(liveAmountDueAtDelivery)}</span>
              </div>
            )}
          </div>
          {hasPending ? (
            <p className="mt-3 text-xs text-accent-600">⚠️ {livePendingItems.map((p) => `${p.name} (${npr(p.priceMin)}–${npr(p.priceMax)})`).join(', ')} priced at delivery, on top of the confirmed total above.</p>
          ) : !liveFreeDelivery && (
            <p className="mt-3 text-xs text-slate-400">🚚 Orders above {npr(FREE_DELIVERY_MIN)} ship free!</p>
          )}
        </div>
      </div>
    </div>
  );
}
