import { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from '../context/CartContext.jsx';
import api, { npr, shortAddress } from '../api.js';
import {
  Dot, CashIcon, BankIcon, CheckIcon, SuccessIcon, ErrorIcon, WarningIcon,
  MemberIcon, QuickServiceIcon, LocationIcon, CelebrateIcon, DeliveryIcon,
  ReceiptIcon, SmsIcon, MailIcon, DevModeIcon,
} from '../components/Icons.jsx';
import { loadDraft, saveDraft } from '../draft.js';
import { rememberOrder } from '../orderHistory.js';
import { fileToCompressedDataUrl } from '../utils/image.js';
import MapPicker from '../components/MapPicker.jsx';
import PhoneInput from '../components/PhoneInput.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import NepaliDateInput from '../components/NepaliDateInput.jsx';
import { ADToBS } from 'bikram-sambat-js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';

const STEPS = ['Details', 'Review & Pay', 'Confirm'];
const emptyLoc = { text: '', lat: null, lng: null };
const MIN_LEAD_DAYS_NORMAL = 3;
const PICKUP_HOUR_MIN = '08:00';
const PICKUP_HOUR_MAX = '18:00';

// Collection windows, offered as buttons. A bare <input type="time"> let the
// customer type 23:00 - browsers do NOT enforce min/max on typed input - and
// they only found out it was rejected after submitting the whole form. The
// stored value is still the plain "HH:MM" start of the window, exactly what
// the server already expects and validates, so nothing changes behind this.
const PICKUP_SLOTS = [
  { value: '08:00', label: '8 – 10 AM' },
  { value: '10:00', label: '10 AM – 12 PM' },
  { value: '12:00', label: '12 – 2 PM' },
  { value: '14:00', label: '2 – 4 PM' },
  { value: '16:00', label: '4 – 6 PM' },
];

// The review step reads back what the customer chose, so it should say it the
// way they chose it: the window they tapped, not the 24-hour value behind it,
// and a date a person can check against their week rather than "2027-01-01".
const slotLabel = (value) => PICKUP_SLOTS.find((s) => s.value === value)?.label ?? value;
function longDate(iso) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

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
// COD's floor is 0 — Cash on Delivery really does mean the customer can pay
// nothing now. The slider is still offered so they can prepay part of it if
// they want to; it just no longer forces them to.
const COD_MIN_DEPOSIT_PERCENT = 0;
const ONLINE_MIN_DEPOSIT_PERCENT = 30;

// Cash on Delivery is a genuine pay-nothing-now route again, so it can be
// called by its own name. The description mentions the optional prepayment
// rather than hiding it, since choosing this option reveals a slider.
const PAYMENT_METHODS = [
  {
    id: 'cod',
    label: `Cash on Delivery`,
    desc: `Pay nothing now — the full amount in cash when we deliver. You can still prepay part of it if you'd like`,
    Icon: CashIcon,
  },
  { id: 'esewa', label: 'eSewa', desc: `Pay now by QR — in full, or any amount from ${ONLINE_MIN_DEPOSIT_PERCENT}%`, dotClass: 'bg-[#60bb46]' },
  { id: 'khalti', label: 'Khalti', desc: `Pay now by QR — in full, or any amount from ${ONLINE_MIN_DEPOSIT_PERCENT}%`, dotClass: 'bg-[#5c2d91]' },
  { id: 'bank', label: 'Bank Transfer', desc: `Transfer to our account now — in full, or any amount from ${ONLINE_MIN_DEPOSIT_PERCENT}%`, Icon: BankIcon },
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
  // Once the customer picks a delivery date themselves we stop moving it. Until
  // then it tracks the earliest legal day, which matters because the minimum
  // shortens from 3 days to 1 the moment the quote confirms Quick Service.
  const deliveryDateTouched = useRef(!!draft?.form?.deliveryDate);
  const [pickup, setPickup] = useState(() => draft?.pickup ?? emptyLoc);
  const [delivery, setDelivery] = useState(() => draft?.delivery ?? emptyLoc);
  const [sameAddress, setSameAddress] = useState(() => draft?.sameAddress ?? true);
  const [payment, setPayment] = useState(() => draft?.payment ?? 'cod');
  const [notes, setNotes] = useState(() => draft?.notes ?? '');

  // The customer pays any amount they like up front, down to a method-specific
  // floor (COD_MIN_DEPOSIT_PERCENT / ONLINE_MIN_DEPOSIT_PERCENT) — and COD's
  // floor is zero, so its default is to pay nothing now. If they do choose to
  // prepay on a COD order, depositChannel picks which QR/account that goes
  // through. depositPercent resets to a sane default whenever the top-level
  // payment choice changes.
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

  // Zero deposit = nothing to pay through a channel and nothing to
  // screenshot, so the QR card, the proof upload and every gate that waits on
  // proofUrl all stand down. Mirrors the same rule on the server, which is
  // what actually decides (backend/routes/orders.js, `depositRequired`).
  // Only reachable on COD — the online methods' floor is above zero.
  const depositRequired = depositPercent > 0;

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
  // Points are opt-in via a tickbox that reuses the phone already entered
  // above, instead of a second phone field asking for the same number again.
  // Opt-in also keeps the volume of /membership/lookup-by-phone calls exactly
  // where it was: that endpoint has a GLOBAL 120-per-15-min cap shared by every
  // visitor, so firing it automatically on each checkout could 429 real
  // customers at a busy moment.
  const [earnPoints, setEarnPoints] = useState(() => draft?.earnPoints ?? false);
  const [useOtherNumber, setUseOtherNumber] = useState(() => draft?.useOtherNumber ?? false);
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
      setEarnPoints(true); // they just proved membership - claim the points by default
      setUseOtherNumber(false);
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
    if (pendingDiscount?.phone) {
      // A redeemed discount only validates against the membership that earned
      // it, so the order MUST carry that phone number - the server rejects the
      // code otherwise. Lock the opt-in on while the discount is applied.
      setMemberPhone(pendingDiscount.phone);
      setEarnPoints(true);
      setUseOtherNumber(true);
    }
  }, []); // eslint-disable-line

  // Keep the draft's 8-hour clock alive across refreshes/navigation without
  // ever resetting it — saveDraft always preserves the original createdAt.
  // OTP verification and the payment-proof upload are deliberately excluded
  // (see state declarations above): those must always be freshly redone.
  useEffect(() => {
    saveDraft({ step, form, pickup, delivery, sameAddress, payment, depositChannel, depositPercent, notes, memberPhone, earnPoints, useOtherNumber });
  }, [step, form, pickup, delivery, sameAddress, payment, depositChannel, depositPercent, notes, memberPhone, earnPoints, useOtherNumber]);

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
  // When the outstanding code dies. Taken from the server response rather than
  // re-deriving OTP_TTL_MS here, so the two can never drift apart.
  const [otpExpiresAt, setOtpExpiresAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  // Tick only while a live, unverified code is actually outstanding.
  useEffect(() => {
    if (!otpExpiresAt || otpVerified) return undefined;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [otpExpiresAt, otpVerified]);

  // Online-payment screenshot state
  const [proofUrl, setProofUrl] = useState('');
  const [proofPreview, setProofPreview] = useState('');
  // The exact amount the uploaded screenshot was paid for. "Edit" now sits
  // right beside the payment card, so going back to change the cart or the
  // delivery address — either of which moves the total — would otherwise leave
  // a screenshot for the OLD amount attached to the order, and the shop
  // verifies that screenshot against what is owed.
  const [proofForAmount, setProofForAmount] = useState(null);
  const [uploading, setUploading] = useState(false);

  const [error, setError] = useState('');
  // Every failed check, not just the first: with ~8 required fields spread down
  // a long page, surfacing one at a time made the customer fix, scroll, submit,
  // and repeat.
  const [fieldErrors, setFieldErrors] = useState([]); // [{ field, message }]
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
    if (!form.pickupDate || !minDelivery) return;
    // Prefill the earliest date we can actually manage, and repair it if the
    // pickup date (or the lead time, once the quote resolves Quick Service)
    // moves it out of range. Only ever fills a blank or pulls an impossible
    // date forward to the minimum - a later date the customer chose on purpose
    // is left alone.
    if (!deliveryDateTouched.current || !form.deliveryDate || form.deliveryDate < minDelivery) {
      setForm((f) => (f.deliveryDate === minDelivery ? f : { ...f, deliveryDate: minDelivery }));
    }
  }, [form.pickupDate, minDelivery]); // eslint-disable-line

  const hasPending = quote ? quote.hasPending : cartHasPending;
  // Needs a resolved quote always, and a deposit screenshot only when there
  // is a deposit to evidence. The quote works fine even when the cart has a
  // pending item, since the deposit is only ever a % of the confirmed
  // portion, never the undetermined part.
  const canPlace = otpVerified && (!depositRequired || !!proofUrl) && !!quote && !busy && !quote?.mixedCart;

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
    setProofForAmount(null);
  }, [payment, depositChannel, depositPercent]);

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setError('');
    clearFieldError(k);
  };
  const effectiveDelivery = sameAddress ? pickup : delivery;
  // Which number earns the points: the one already typed above unless they say
  // their membership is under a different one. Empty = not claiming points.
  const memberPhoneEffective = !earnPoints ? '' : (useOtherNumber ? memberPhone : form.phone);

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

  // What a range-priced item will really add, quantity included — the item
  // line and the sidebar both used to print the UNIT range, so two lehengas
  // read "Rs. 400–800" when they will cost Rs. 800–1600.
  const pendingMin = livePendingItems.reduce((s, p) => s + p.priceMin * p.qty, 0);
  const pendingMax = livePendingItems.reduce((s, p) => s + p.priceMax * p.qty, 0);
  // The honest headline for a cart with a to-be-priced item. "Confirmed
  // Total" was the biggest number on the page and read as the price, so a
  // lehenga order announced itself as Rs. 106 (the delivery fee alone).
  const estimatedMin = liveConfirmedTotal != null ? liveConfirmedTotal + pendingMin : null;
  const estimatedMax = liveConfirmedTotal != null ? liveConfirmedTotal + pendingMax : null;
  const rangeText = (min, max) => (min === max ? npr(min) : `${npr(min)} – ${npr(max)}`);

  // Same invariant the payment-method effect above enforces ("it was proof of a
  // different payment"), extended to the amount: if the total moves after the
  // screenshot was uploaded, that screenshot is no longer proof of this order.
  useEffect(() => {
    if (!proofUrl || proofForAmount == null || liveAmountDueNow == null) return;
    if (liveAmountDueNow !== proofForAmount) {
      setProofUrl('');
      setProofPreview('');
      setProofForAmount(null);
      setError('Your total changed, so that payment screenshot no longer matches. Please pay the new amount and upload a fresh screenshot.');
    }
  }, [liveAmountDueNow]); // eslint-disable-line

  // Debounced live lookup so we can greet a returning member / catch typos
  // before they submit — the backend re-validates authoritatively regardless.
  // Only fires once a full 10-digit number is entered (no point 404-ing on
  // every partial digit while they're still typing).
  useEffect(() => {
    setMembershipError('');
    setMembershipName('');
    if (!earnPoints || memberPhoneEffective.length < 14) { setMembershipChecking(false); return; }
    setMembershipChecking(true);
    const t = setTimeout(async () => {
      try {
        const { name } = await api.lookupMembershipByPhone(memberPhoneEffective);
        setMembershipName(name);
      } catch {
        setMembershipError('No membership found with that phone number.');
      } finally {
        setMembershipChecking(false);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [earnPoints, memberPhoneEffective]);

  // Red highlight helper for the offending input.
  const hasFieldError = (f) => fieldErrors.some((e) => e.field === f);
  const ringFor = (f) => (hasFieldError(f) ? ' ring-2 ring-red-400 border-red-400' : '');

  // Countdown for the outstanding code, so the deadline is visible instead of
  // silently running out behind the customer.
  const otpMsLeft = otpExpiresAt ? Math.max(0, otpExpiresAt - now) : null;
  const otpClock = otpMsLeft != null
    ? `${Math.floor(otpMsLeft / 60000)}:${String(Math.floor(otpMsLeft / 1000) % 60).padStart(2, '0')}`
    : '';

  function clearFieldError(f) {
    setFieldErrors((prev) => prev.filter((e) => e.field !== f));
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
    const errs = [];
    const add = (field, message) => errs.push({ field, message });

    if (!form.name.trim()) add('name', 'Enter your full name.');
    if (!/^\+977\d{10}$/.test(form.phone)) add('phone', 'Enter a valid Nepal phone: +977 followed by 10 digits.');
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) add('email', 'Enter a valid email address, or leave it blank.');

    // One message per field: the checks below each field are ordered most
    // fundamental first, so we never tell someone their pin is outside the
    // valley when they have not dropped one yet.
    if (!pickup.text) add('pickup', 'Set a pickup address.');
    else if (pickup.lat == null || pickup.lng == null)
      add('pickup', 'Drop a pin on the map for pickup — the typed address alone does not tell us the exact spot.');
    else if (quote?.pickupInValley === false)
      add('pickup', 'Pickup is only available within Kathmandu Valley (Kathmandu, Bhaktapur, Lalitpur).');
    else if (quote?.pickupInQuickZone === false)
      add('pickup', "Quick Service pickup isn't available here — choose a spot inside the fast-service zone, or use normal service.");

    if (!sameAddress && !delivery.text) add('delivery', 'Set a delivery address.');
    else if (quote?.deliveryInQuickZone === false)
      add('delivery', "Quick Service delivery isn't available here — choose a spot inside the fast-service zone, or use normal service.");

    if (!form.pickupDate) add('pickupDate', 'Choose a preferred pickup date.');
    if (!form.pickupTime || form.pickupTime < PICKUP_HOUR_MIN || form.pickupTime > PICKUP_HOUR_MAX)
      add('pickupTime', 'Choose a pickup time window.');
    if (!form.deliveryDate) add('deliveryDate', 'Choose a delivery date.');
    else if (form.pickupDate && form.deliveryDate < minDeliveryDate(form.pickupDate, minLeadDays))
      add('deliveryDate', `Delivery must be at least ${minLeadDays} day${minLeadDays > 1 ? 's' : ''} after pickup.`);

    return errs;
  }

  function goReview() {
    const errs = validateDetails();
    if (errs.length) {
      setFieldErrors(errs);
      setError('');
      focusField(errs[0].field); // jump to the first; the rest are listed and clickable
      return;
    }
    setFieldErrors([]);
    setError('');
    setStep(1);
  }

  async function sendOtp() {
    // Never start the 5-minute clock before the slow part - paying in another
    // app and screenshotting it - is already done. Nothing to wait for when
    // there is no deposit, so the code can be sent straight away.
    if (depositRequired && !proofUrl) return setError('Please complete your payment and upload the screenshot above first.');
    if (otpChannel === 'email' && !/^\S+@\S+\.\S+$/.test(form.email)) {
      return setError('Enter a valid email above to receive the OTP by email.');
    }
    setError(''); setBusy(true);
    try {
      const res = await api.sendOtp(form.phone, form.email, otpChannel);
      setOtpSent(true);
      setOtpCode('');
      setOtpExpiresAt(res.expiresAt ?? null);
      setNow(Date.now());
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
      setProofForAmount(liveAmountDueNow);
    } catch (err) {
      setProofPreview('');
      setError(err.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function placeOrder() {
    if (depositRequired && !proofUrl) return setError('Please upload your payment screenshot first.');
    const memPhone = memberPhoneEffective.length === 14 ? memberPhoneEffective : '';
    // The server rejects the whole order if this number is not a real member,
    // so stop here rather than letting a known-bad value fail at submit.
    if (memPhone && membershipError) return setError('That membership number was not found. Correct it, or untick “I\'m a Goodwill member” to order without points.');
    setError(''); setBusy(true);
    try {
      const payload = {
        customer: { name: form.name, phone: form.phone, email: form.email },
        cart: items.map((i) => ({ id: i.id, qty: i.qty })),
        addresses: { pickup, delivery: effectiveDelivery },
        pickup: { date: form.pickupDate, time: form.pickupTime },
        deliveryDate: form.deliveryDate,
        payment: depositRequired
          ? { method: payment, channel: depositChannel, depositPercent, proofUrl }
          : { method: payment, channel: null, depositPercent: 0, proofUrl: '' },
        notes: notes || undefined,
        memberPhone: memPhone || undefined,
        redeemCode: pendingDiscount?.code || undefined,
      };
      const { order } = await api.createOrder(payload);
      // Remember it on this device so the customer can find it again
      // without being a member and without keeping the Order ID.
      rememberOrder(order);
      localStorage.removeItem('gw_pending_discount');
      clear();
      navigate(`/invoice/${order.id}`, { state: { justPlaced: true } });
    } catch (e) {
      // The code lapsed between verifying and submitting - the server re-checks
      // expiry on every order. By this point the customer has already paid, so
      // put them back on the verify step with the screenshot and every other
      // answer intact instead of stranding them on a dead error.
      if (e.code === 'otp_required') {
        setOtpVerified(false);
        setOtpSent(false);
        setOtpCode('');
        setOtpExpiresAt(null);
        setError('Your verification code expired. Send a new one below — your payment screenshot is still attached.');
      } else {
        setError(e.message);
      }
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
              {i < step ? <CheckIcon size={15} strokeWidth={3} /> : i + 1}
            </div>
            <span className={`text-sm font-medium truncate ${i === step ? 'text-brand-700' : 'text-slate-400'}`}>{s}</span>
            {i < STEPS.length - 1 && <div className={`flex-1 h-0.5 ${i < step ? 'bg-green-500' : 'bg-slate-200'}`} />}
          </div>
        ))}
      </div>

      {(error || fieldErrors.length > 0) && (
        <div className="mb-5 rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">
          {error && <p>{error}</p>}
          {fieldErrors.length === 1 && <p>{fieldErrors[0].message}</p>}
          {fieldErrors.length > 1 && (
            <>
              <p className="font-semibold mb-1">Please fix {fieldErrors.length} things before continuing:</p>
              <ul className="list-disc pl-5 space-y-1">
                {fieldErrors.map((fe) => (
                  <li key={fe.field + fe.message}>
                    <button type="button" onClick={() => focusField(fe.field)} className="text-left hover:underline">
                      {fe.message}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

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
                      <SuccessIcon size={14} className="mr-1" />Logged in as <b>{loggedInMember.name}</b> ({loggedInMember.membershipId}) — {loggedInMember.points} points. Details filled in below.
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
                      <MemberIcon size={14} className="mr-1" />Already a member? Log in to autofill your details
                    </button>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div><label htmlFor="co-name" className="label">Full name *</label><input id="co-name" ref={nameRef} className={`input${ringFor('name')}`} value={form.name} onChange={set('name')} placeholder="Ram Bahadur" /></div>
                    <div><label htmlFor="co-phone" className="label">Phone (Nepal) *</label><PhoneInput id="co-phone" ref={phoneRef} className={ringFor('phone')} value={form.phone} onChange={set('phone')} /></div>
                  </div>
                  <div><label htmlFor="co-email" className="label">Email (optional)</label><input id="co-email" ref={emailRef} className={`input${ringFor('email')}`} value={form.email} onChange={set('email')} placeholder="you@example.com" /></div>
                  <div><label className="label">Preferred pickup date *<NepaliDateInput ref={dateRef} className={`input${ringFor('pickupDate')}`} value={form.pickupDate} onChange={set('pickupDate')} /></label></div>
                  <div
                    ref={pickupTimeRef} tabIndex={-1}
                    className={`outline-none scroll-mt-24 rounded-xl${hasFieldError('pickupTime') ? ' ring-2 ring-red-400 p-2 -m-2' : ''}`}
                  >
                    <span className="label block">Preferred pickup time</span>
                    <div role="group" aria-label="Preferred pickup time" className="flex flex-wrap gap-2">
                      {PICKUP_SLOTS.map((slot) => (
                        <button
                          key={slot.value} type="button" aria-pressed={form.pickupTime === slot.value}
                          onClick={() => { setForm((f) => ({ ...f, pickupTime: slot.value })); clearFieldError('pickupTime'); }}
                          className={`px-3 py-2 rounded-xl text-sm font-medium border-2 transition ${
                            form.pickupTime === slot.value
                              ? 'border-brand-600 bg-brand-50 text-brand-700'
                              : 'border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">We collect between {PICKUP_HOUR_MIN} and {PICKUP_HOUR_MAX}.</p>
                  </div>
                  {quote?.quickServiceEligible && (
                    <div className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-accent-50 to-orange-50 border border-accent-200 px-4 py-2.5 text-sm font-semibold text-accent-700">
                      <QuickServiceIcon size={14} className="mr-1 fill-current" />This order qualifies for Quick Service — next-day delivery available!
                    </div>
                  )}
                  <div>
                    <label className="label">When do you want your item delivered? *
                    <NepaliDateInput
                      ref={deliveryDateRef} className={`input${ringFor('deliveryDate')}`}
                      value={form.deliveryDate}
                      onChange={(e) => { deliveryDateTouched.current = true; set('deliveryDate')(e); }}
                      disabled={!form.pickupDate} placeholder="Pick a pickup date first"
                    /></label>
                    <p className="mt-1.5 text-xs text-slate-400">
                      {!form.pickupDate
                        ? 'Pick a pickup date first.'
                        : form.deliveryDate === minDelivery
                          ? `Set to the earliest we can manage (${toBS(minDelivery)}) — pick a later date if you'd prefer.`
                          : `Earliest possible is ${toBS(minDelivery)} — ${minLeadDays} day${minLeadDays > 1 ? 's' : ''} after pickup${quote?.quickServiceEligible ? ', with Quick Service' : ''}.`}
                    </p>
                  </div>
                </div>

                <div ref={pickupRef} tabIndex={-1} className={`card p-6 space-y-4 outline-none scroll-mt-24${hasFieldError('pickup') ? ' ring-2 ring-red-400' : ''}`}>
                  <h2 className="font-bold text-lg flex items-center gap-2"><LocationIcon size={18} /> Pickup Location</h2>
                  <p className="text-xs text-slate-400 -mt-2">We collect laundry ourselves, so pickup is only available within Kathmandu Valley (Kathmandu, Bhaktapur, Lalitpur).</p>
                  <MapPicker label="Pickup address" value={pickup} onChange={(v) => { setPickup(v); clearFieldError('pickup'); }} />
                  {quote?.pickupInValley === false && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
                      <WarningIcon size={14} className="mr-1" />This pin looks outside Kathmandu Valley. Sorry, we can't send someone to pick up from here — please choose a pickup point within Kathmandu, Bhaktapur or Lalitpur.
                    </div>
                  )}
                  {quote?.pickupInQuickZone === false && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
                      <QuickServiceIcon size={14} className="mr-1 fill-current" />This pin is outside our Quick Service zone. Quick Service needs pickup inside the fast-service area (or within 1km of it) — choose a different spot, or switch to normal service.
                    </div>
                  )}
                </div>

                <div ref={deliveryRef} tabIndex={-1} className={`card p-6 space-y-4 outline-none scroll-mt-24${hasFieldError('delivery') ? ' ring-2 ring-red-400' : ''}`}>
                  <label className="flex items-center gap-2 font-medium cursor-pointer">
                    <input type="checkbox" checked={sameAddress} onChange={(e) => setSameAddress(e.target.checked)} className="w-4 h-4 accent-brand-700" />
                    Delivery address is the same as pickup
                  </label>
                  <p className="text-xs text-slate-400">Delivery is available anywhere in Nepal — priced by distance within the valley, a flat fee beyond it.</p>
                  {!sameAddress && <MapPicker label="Delivery address" value={delivery} onChange={(v) => { setDelivery(v); clearFieldError('delivery'); }} />}
                  {quote?.deliveryInQuickZone === false && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm font-medium">
                      <QuickServiceIcon size={14} className="mr-1 fill-current" />This pin is outside our Quick Service zone. Quick Service needs delivery inside the fast-service area (or within 1km of it) — choose a different spot, or switch to normal service.
                    </div>
                  )}
                </div>

                {/* Free-delivery messaging */}
                {liveFreeDelivery ? (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 px-4 py-3 text-sm font-semibold text-green-700">
                    <CelebrateIcon size={18} /> You've unlocked FREE delivery!
                  </motion.div>
                ) : (
                  <div className="flex items-start gap-2 rounded-xl bg-gradient-to-r from-accent-50 to-orange-50 border border-accent-200 px-4 py-3 text-sm font-medium text-accent-700">
                    <DeliveryIcon size={18} className="mt-0.5" />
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
                    <span className="font-medium text-brand-700"><CelebrateIcon size={14} className="mr-1" />Discount applied: <b>-{npr(pendingDiscount.discountNPR)}</b> (code {pendingDiscount.code})</span>
                    <button
                      type="button"
                      onClick={() => { localStorage.removeItem('gw_pending_discount'); setPendingDiscount(null); }}
                      className="text-xs text-slate-400 hover:text-red-500"
                    >
                      Remove
                    </button>
                  </motion.div>
                )}

                {/* Goodwill Points — one tickbox reusing the phone already given above.
                    This used to be a second always-visible phone field, so almost everyone
                    was asked to type the same number twice with no explanation of why. */}
                <div className="card p-6 space-y-3">
                  <h2 className="font-bold text-lg flex items-center gap-2"><MemberIcon size={18} /> Goodwill Points <span className="text-sm font-normal text-slate-400">(optional)</span></h2>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox" className="mt-0.5 w-4 h-4 accent-brand-700"
                      checked={earnPoints} disabled={!!pendingDiscount}
                      onChange={(e) => setEarnPoints(e.target.checked)}
                    />
                    <span className="text-sm">
                      <span className="font-medium">I'm a Goodwill member — earn points on this order</span>
                      {earnPoints && !useOtherNumber && (
                        <span className="block text-xs text-slate-400">
                          Using the phone number you entered above{/^\+977\d{10}$/.test(form.phone) ? ` (${form.phone})` : ''}.
                        </span>
                      )}
                    </span>
                  </label>

                  {earnPoints && (
                    <>
                      {useOtherNumber ? (
                        <div className="space-y-2">
                          <PhoneInput aria-label="Membership phone number" value={memberPhone} onChange={(e) => setMemberPhone(e.target.value)} />
                          {!pendingDiscount && (
                            <button type="button" onClick={() => setUseOtherNumber(false)} className="text-xs text-slate-400 hover:underline">
                              Use the number I entered above instead
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setUseOtherNumber(true); if (memberPhone.length < 14) setMemberPhone(form.phone); }}
                          className="text-xs text-brand-700 font-medium hover:underline"
                        >
                          My membership is under a different number
                        </button>
                      )}

                      {membershipChecking ? (
                        <p className="text-xs text-slate-400">Checking…</p>
                      ) : membershipName ? (
                        <p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">
                          <SuccessIcon size={14} className="mr-1" />Welcome back, <b>{membershipName}</b>! You'll earn Goodwill Points on this order.
                        </p>
                      ) : membershipError ? (
                        <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
                          <ErrorIcon size={14} className="mr-1" />{membershipError} Untick the box above to continue without membership.
                        </p>
                      ) : null}
                    </>
                  )}

                  {pendingDiscount ? (
                    <p className="text-xs text-slate-400">
                      Required while your points discount is applied — remove the discount above to turn this off.
                    </p>
                  ) : !earnPoints ? (
                    <p className="text-xs text-slate-500">
                      Not a member yet?{' '}
                      <Link to="/membership/signup" className="text-brand-700 font-medium hover:underline">Become a member</Link> to earn points on every order.
                    </p>
                  ) : null}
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

                <button type="submit" className="btn-primary w-full">Review &amp; Pay →</button>
              </motion.form>
            )}

            {/* STEP 2: REVIEW + CHOOSE PAYMENT + PAY */}
            {step === 1 && (
              <motion.div key="review" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                {/* What is in the bag, and nothing else. Every number lives in
                    the sticky Order Total panel instead — this card and that
                    panel used to render the same subtotal/delivery/total table
                    side by side, so the same figure appeared six times on one
                    screen. */}
                <div className="card p-6">
                  <div className="flex items-baseline justify-between mb-4">
                    <h2 className="font-bold text-lg">Your order</h2>
                    <Link to="/cart" className="text-sm font-medium text-brand-700 hover:underline">Edit items</Link>
                  </div>
                  <div className="divide-y">
                    {items.map((i) => (
                      <div key={i.id} className="py-2.5 flex justify-between gap-4 text-sm">
                        <span>
                          {i.name}
                          {i.qty > 1 && <span className="text-slate-400"> × {i.qty}</span>}
                        </span>
                        {i.priceType === 'range' ? (
                          <span className="text-right shrink-0">
                            <span className="font-medium text-accent-600">{npr(i.priceMin * i.qty)} – {npr(i.priceMax * i.qty)}</span>
                            <span className="block text-xs text-slate-400">priced when we see it</span>
                          </span>
                        ) : (
                          <span className="font-medium shrink-0">{npr(i.priceNPR * i.qty)}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                {/* A reverse-geocoded address runs to nine comma-separated
                    parts, and printing the identical string twice (pickup and
                    delivery are the same address on most orders) spent six
                    lines of this card on one fact. shortAddress() keeps the
                    part that identifies the place; the map pin itself is what
                    the rider actually navigates by. */}
                <div className="card p-6 text-sm">
                  <div className="flex items-baseline justify-between mb-3">
                    <h2 className="font-bold text-lg">Pickup &amp; delivery</h2>
                    <button type="button" onClick={() => setStep(0)} className="text-sm font-medium text-brand-700 hover:underline">Edit</button>
                  </div>
                  <dl className="space-y-2">
                    <div className="flex gap-3">
                      <dt className="w-24 shrink-0 text-slate-500">Customer</dt>
                      <dd><b>{form.name}</b> · {form.phone}</dd>
                    </div>
                    {sameAddress ? (
                      <div className="flex gap-3">
                        <dt className="w-24 shrink-0 text-slate-500">Address</dt>
                        <dd>{shortAddress(pickup.text)} <span className="text-slate-400">· pickup and delivery</span></dd>
                      </div>
                    ) : (
                      <>
                        <div className="flex gap-3">
                          <dt className="w-24 shrink-0 text-slate-500">Pick up at</dt>
                          <dd>{shortAddress(pickup.text)}</dd>
                        </div>
                        <div className="flex gap-3">
                          <dt className="w-24 shrink-0 text-slate-500">Deliver to</dt>
                          <dd>{shortAddress(effectiveDelivery.text)}</dd>
                        </div>
                      </>
                    )}
                    <div className="flex gap-3">
                      <dt className="w-24 shrink-0 text-slate-500">We collect</dt>
                      <dd>{longDate(form.pickupDate)}, {slotLabel(form.pickupTime)}</dd>
                    </div>
                    <div className="flex gap-3">
                      <dt className="w-24 shrink-0 text-slate-500">Back by</dt>
                      <dd>{longDate(form.deliveryDate)}</dd>
                    </div>
                    {notes && (
                      <div className="flex gap-3">
                        <dt className="w-24 shrink-0 text-slate-500">Notes</dt>
                        <dd>{notes}</dd>
                      </div>
                    )}
                    {membershipName && (
                      <div className="flex gap-3">
                        <dt className="w-24 shrink-0 text-slate-500">Points to</dt>
                        {/* memberPhone still holds the untouched "+977" placeholder
                            whenever the points go to the number already typed
                            above, so this has to read the effective one. */}
                        <dd className="flex items-center gap-1.5"><MemberIcon size={13} /> {membershipName} · {memberPhoneEffective}</dd>
                      </div>
                    )}
                  </dl>
                  {liveDiscountNPR > 0 && <p className="mt-3 text-green-600 font-medium"><CelebrateIcon size={14} className="mr-1" />You saved {npr(liveDiscountNPR)} with your Goodwill Points discount!</p>}
                </div>
                <div className="card p-6 space-y-3">
                  <h2 className="font-bold text-lg">How would you like to pay?</h2>
                  <p className="text-xs text-slate-500 -mt-1">
                    Cash on Delivery takes nothing now. The other methods are paid here, before you place the order.
                  </p>
                  {/* The to-be-priced warning used to be repeated here and in
                      the sidebar and under the item list — three amber boxes
                      on one screen. It now lives only beside the total, which
                      is the number it qualifies. */}
                  {PAYMENT_METHODS.filter((p) => p.id !== 'bank' || bankInfo).map((p) => (
                    <label key={p.id} className={`flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition ${payment === p.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                      <input type="radio" name="pay" checked={payment === p.id} onChange={() => setPayment(p.id)} className="accent-brand-700" />
                      <span className="w-5 grid place-items-center text-brand-700">
                        {p.Icon ? <p.Icon size={18} /> : <Dot className={p.dotClass} size={11} />}
                      </span>
                      <span className="flex-1"><span className="font-semibold block">{p.label}</span><span className="text-xs text-slate-500">{p.desc}</span></span>
                    </label>
                  ))}

                  {payment === 'cod' ? (
                    <div className="rounded-xl bg-brand-50 px-3 py-3 text-sm space-y-3">
                      {/* Optional, and it starts at zero: the slider is an offer to
                          prepay, not a toll. Everything below it — the channel
                          chips and the whole QR/upload card — only appears once
                          the customer actually moves it off 0%. */}
                      <p className="text-brand-700 font-medium">Want to pay part of it now? (optional)</p>
                      <DepositSlider min={COD_MIN_DEPOSIT_PERCENT} percent={depositPercent} onChange={setDepositPercent} />
                      <p className="text-brand-700">
                        {!depositRequired
                          ? liveConfirmedTotal != null
                            ? <>Nothing now — <b>{npr(liveConfirmedTotal)}</b> in cash when we deliver.</>
                            : <>Nothing now — the full amount in cash when we deliver.</>
                          : liveConfirmedTotal != null
                            ? <><b>{npr(liveAmountDueNow)}</b> now, <b>{npr(liveAmountDueAtDelivery)}</b> in cash at delivery.</>
                            : <>You'll pay {depositPercent}% now and the rest in cash at delivery.</>}
                      </p>
                      {depositRequired && (
                        <>
                          <div className="flex flex-wrap gap-2">
                            {['esewa', 'khalti', 'bank'].filter((c) => c !== 'bank' || bankInfo).map((c) => (
                              <button key={c} type="button" onClick={() => setDepositChannel(c)}
                                className={`px-3 py-1.5 rounded-full text-xs font-semibold border-2 transition ${depositChannel === c ? 'border-brand-600 bg-white text-brand-700' : 'border-transparent bg-white/70 text-brand-600 hover:border-brand-300'}`}>
                                {PAYMENT_LABELS[c]}
                              </button>
                            ))}
                          </div>
                          <p className="text-xs text-brand-600">
                            You'll scan the {PAYMENT_LABELS[depositChannel]} {depositChannel === 'bank' ? 'account details' : 'QR'} and upload a screenshot just below.
                          </p>
                        </>
                      )}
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

                {/* Paying happens HERE, a whole step before the phone code is sent. The
                    6-digit code dies 5 minutes after it is SENT (OTP_TTL_MS), verifying
                    does not extend that, and the server re-checks expiry on submit. When
                    this sat behind otpVerified the clock was already running while the
                    customer left for their payment app, so they could return to a dead
                    code having already paid real money.

                    Only rendered when money is actually changing hands now: a plain
                    Cash on Delivery order goes straight from the chooser to phone
                    verification, with no QR and no screenshot to upload. */}
                {depositRequired && (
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
                          <ReceiptIcon size={30} strokeWidth={1.5} className="text-slate-400" />
                          <span className="text-sm text-slate-500">{uploading ? 'Uploading…' : 'Tap to choose a screenshot'}</span>
                          <span className="text-xs text-slate-400">PNG or JPG, up to 3 MB</span>
                          <input type="file" accept="image/*" className="hidden" onChange={onProofSelect} disabled={uploading} />
                        </label>
                      ) : (
                        <div className="space-y-2">
                          <div className="relative rounded-2xl overflow-hidden border border-slate-200">
                            <img src={proofPreview} alt="Payment screenshot preview" className="w-full max-h-56 object-contain bg-slate-50" />
                            {proofUrl && (
                              <span className="absolute top-2 right-2 badge bg-green-100 text-green-700 inline-flex items-center gap-1"><CheckIcon size={12} /> Uploaded</span>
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
                  <button onClick={() => setStep(0)} className="btn-ghost flex-1">← Edit</button>
                  <button
                    onClick={() => { setError(''); setStep(2); }}
                    disabled={(depositRequired && !proofUrl) || !quote}
                    className="btn-primary flex-1"
                  >
                    Continue to verification →
                  </button>
                </div>
                {depositRequired && !proofUrl && (
                  <p className="text-center text-xs text-slate-400 -mt-2">
                    Pay and upload your screenshot above to continue.
                  </p>
                )}
                {(!depositRequired || proofUrl) && !quote && (
                  <p className="text-center text-xs text-slate-400 -mt-2">Calculating your total…</p>
                )}
              </motion.div>
            )}

            {/* STEP 3: VERIFY + PLACE */}
            {step === 2 && (
              <motion.div key="verify" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <div className="card p-6">
                  <h2 className="font-bold text-lg mb-1">Last step — verify your phone</h2>
                  <p className="text-sm text-slate-500 mb-3">
                    {depositRequired ? 'Your payment is done — this' : 'This'} is the last step. We'll send a 6-digit code to
                    confirm the order and prevent fake bookings. It's only valid for a few
                    minutes, which is why we ask for it right before you place the order.
                  </p>

                  {!otpVerified && !otpSent && (!depositRequired || proofUrl) && (
                    <div className="flex gap-2 mb-4">
                      {[
                        { id: 'sms', label: 'Text me (SMS)', Icon: SmsIcon, hint: form.phone },
                        { id: 'email', label: 'Email me', Icon: MailIcon, hint: form.email || 'Enter your email above' },
                      ].map((c) => (
                        <label key={c.id} className={`flex-1 min-w-0 flex flex-col gap-0.5 rounded-xl border-2 px-3 py-2.5 cursor-pointer transition ${otpChannel === c.id ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
                          <span className="flex items-center gap-2 text-sm font-semibold">
                            <input type="radio" name="otpChannel" checked={otpChannel === c.id} onChange={() => setOtpChannel(c.id)} className="accent-brand-700" />
                            <c.Icon size={14} /> {c.label}
                          </span>
                          <span className="text-xs text-slate-500 pl-6 truncate">{c.hint}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {depositRequired && !proofUrl ? (
                    <p className="rounded-xl bg-slate-50 border border-slate-200 text-slate-500 px-4 py-3 text-sm">
                      Go back and complete your payment first — then we'll send your code.
                      That way it can't expire while you're in your payment app.
                    </p>
                  ) : !otpVerified ? (
                    <>
                      {!otpSent ? (
                        <button onClick={sendOtp} disabled={busy} className="btn-blue w-full">{busy ? 'Sending…' : `Send code via ${otpChannel === 'email' ? 'Email' : 'SMS'}`}</button>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-xs text-slate-500">
                            Code sent via {otpChannel === 'email' ? 'email to' : 'SMS to'} <b>{otpChannel === 'email' ? form.email : form.phone}</b>.
                            {otpMsLeft != null && (otpMsLeft > 0
                              ? <> Valid for <b>{otpClock}</b>.</>
                              : <> <b className="text-red-600">This code has expired</b> — tap Resend for a new one.</>)}
                          </p>
                          {devCode && (
                            <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2 text-xs">
                              <DevModeIcon size={13} /> Dev/mock mode — your code is <b>{devCode}</b>.
                            </div>
                          )}
                          <input
                            aria-label="Verification code"
                            className="input text-center text-2xl tracking-[0.5em] font-bold" maxLength={6}
                            placeholder="••••••" value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                          />
                          <div className="flex gap-2">
                            <button onClick={verifyOtp} disabled={busy || otpCode.length !== 6 || otpMsLeft === 0} className="btn-primary flex-1">{busy ? 'Verifying…' : 'Verify Code'}</button>
                            <button onClick={sendOtp} disabled={busy} className="btn-ghost">Resend</button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="rounded-xl bg-green-50 border border-green-200 text-green-700 px-4 py-3 flex items-center gap-2">
                      <SuccessIcon size={18} /> Phone verified — place your order below.
                    </div>
                  )}
                </div>

                <div className="flex gap-3">
                  <button onClick={() => setStep(1)} className="btn-ghost flex-1">← Back</button>
                  <button onClick={placeOrder} disabled={!canPlace} className="btn-primary flex-1">
                    {busy
                      ? 'Placing order…'
                      : !depositRequired
                        ? 'Place Order'
                        : payment === 'cod'
                          ? 'Submit Deposit & Place Order'
                          : 'Submit Payment & Place Order'}
                  </button>
                </div>
                {!otpVerified && (
                  <p className="text-center text-xs text-slate-400 -mt-2">Verify your phone above to enable this button.</p>
                )}
                {otpVerified && (!depositRequired || proofUrl) && !quote && (
                  <p className="text-center text-xs text-slate-400 -mt-2">Calculating your total…</p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Summary sidebar — the single place every figure is stated. On the
            review step it is the ONLY money on screen, so on a phone (where
            this column stacks last) it has to come before the payment choice
            rather than after it. Sticky only on desktop; stuck to the top of a
            phone screen it would just eat the viewport. */}
        <div className={`card p-6 h-fit lg:sticky lg:top-20${step === 1 ? ' order-first lg:order-none' : ''}`}>
          <h2 className="font-bold mb-3">Order Total</h2>
          {liveFreeDelivery && (
            <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-green-50 border border-green-200 px-2.5 py-1.5 text-xs font-semibold text-green-700">
              <CelebrateIcon size={14} /> FREE delivery unlocked!
            </div>
          )}
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Items ({count})</span>
              <span className="text-right">
                {liveConfirmedSubtotal != null ? npr(liveConfirmedSubtotal) : '—'}
                {/* The to-be-priced part shown as what it adds, quantity and
                    all — not as a bare "Rs. 0 confirmed", which read like the
                    order was free. */}
                {hasPending && pendingMax > 0 && (
                  <span className="block text-xs text-accent-600">+ {rangeText(pendingMin, pendingMax)} to come</span>
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Delivery</span>
              <span>{liveFreeDelivery ? 'FREE' : liveDeliveryFee != null ? npr(liveDeliveryFee) : (quoteLoading ? 'Calculating…' : 'By distance')}</span>
            </div>
            {liveDiscountNPR > 0 && (
              <div className="flex justify-between text-green-600 font-medium"><span>Discount</span><span>-{npr(liveDiscountNPR)}</span></div>
            )}
            {/* Headline. With a range-priced item the honest number is the
                estimate INCLUDING it: "Confirmed Total" put the delivery fee
                alone in the biggest type on the page, so a lehenga order
                announced itself as Rs. 106. */}
            {hasPending ? (
              <div className="border-t pt-2">
                <div className="flex justify-between items-baseline gap-2">
                  <span className="font-extrabold">Estimated total</span>
                  <span className="font-extrabold text-accent-600 text-right leading-tight">
                    {estimatedMin != null ? rangeText(estimatedMin, estimatedMax) : '—'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {liveConfirmedTotal != null ? npr(liveConfirmedTotal) : '—'} confirmed now
                </p>
              </div>
            ) : (
              <div className="border-t pt-2 flex justify-between font-extrabold text-lg">
                <span>Total</span>
                <span className="text-accent-600">{liveConfirmedTotal != null ? npr(liveConfirmedTotal) : '—'}</span>
              </div>
            )}
            {depositRequired ? (
              <>
                <div className="border-t pt-1.5 flex justify-between text-brand-700 font-semibold">
                  <span>Pay now ({depositPercent}%)</span>
                  <span>{liveAmountDueNow != null ? npr(liveAmountDueNow) : '—'}</span>
                </div>
                {liveAmountDueAtDelivery > 0 && (
                  <div className="flex justify-between text-slate-500">
                    <span>In cash at delivery</span>
                    <span className="text-right">
                      {hasPending && pendingMax > 0
                        ? rangeText(liveAmountDueAtDelivery + pendingMin, liveAmountDueAtDelivery + pendingMax)
                        : npr(liveAmountDueAtDelivery)}
                    </span>
                  </div>
                )}
              </>
            ) : (
              // Nothing is being paid now, so "Pay now (0%) — Rs 0" would be
              // noise. Say the one thing that matters instead.
              <div className="border-t pt-1.5 flex justify-between gap-2 text-brand-700 font-semibold">
                <span>Pay in cash at delivery</span>
                <span className="text-right">
                  {liveAmountDueAtDelivery == null
                    ? '—'
                    : hasPending && pendingMax > 0
                      ? rangeText(liveAmountDueAtDelivery + pendingMin, liveAmountDueAtDelivery + pendingMax)
                      : npr(liveAmountDueAtDelivery)}
                </span>
              </div>
            )}
          </div>
          {hasPending ? (
            // The ONLY place this is now said. It sits against the estimate,
            // which is the number it qualifies.
            <p className="mt-3 text-xs text-accent-700 bg-accent-50 border border-accent-200 rounded-lg px-3 py-2">
              <WarningIcon size={13} /> {livePendingItems.map((p) => p.name).join(', ')} {livePendingItems.length > 1 ? 'are' : 'is'} priced once we see
              {livePendingItems.length > 1 ? ' them' : ' it'} — by fabric, size and condition. You pay that part in cash at delivery.
            </p>
          ) : !liveFreeDelivery && (
            <p className="mt-3 text-xs text-slate-400"><DeliveryIcon size={13} className="mr-1" />Orders above {npr(FREE_DELIVERY_MIN)} ship free!</p>
          )}
        </div>
      </div>
    </div>
  );
}
