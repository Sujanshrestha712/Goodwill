import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { nanoid, customAlphabet } from 'nanoid';
import db from '../db.js';
import { signToken, requireMember } from '../middleware/auth.js';
import { saveProfileImage } from '../services/uploads.js';
import { rateLimit } from '../services/ratelimit.js';
import { sendSms } from '../services/sms.js';
import { sendEmail } from '../services/email.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();

const capStr = (v, max) => String(v ?? '').trim().slice(0, max);
const emailValid = (e) => /^\S+@\S+\.\S+$/.test(e);
const phoneValid = (p) => /^\+977\d{10}$/.test(p);

// Serial membership number: GW-M-0001, GW-M-0002, … (never reused/random —
// members want a memorable, sequential ID, unlike order codes).
function nextMembershipId() {
  const n = db.nextCounter('membership', 0); // starts at 1, unlike order's 1000-base
  return `GW-M-${String(n).padStart(4, '0')}`;
}

function publicMember(m) {
  return {
    membershipId: m.membershipId,
    name: m.name,
    email: m.email,
    phone: m.phone,
    location: m.location,
    points: m.points,
    profileImage: m.profileImage || null,
    createdAt: m.createdAt,
  };
}

// POST /api/membership/signup
// { name, email, phone, location, password } — phone must already have a
// verified OTP (send/verify via the shared /api/otp endpoints beforehand).
router.post('/signup', (req, res) => {
  const limit = rateLimit(`member-signup:ip:${req.ip}`, { max: 10, windowMs: 60 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many attempts. Please try again later.' });

  const name = capStr(req.body.name, 80);
  const email = capStr(req.body.email, 120).toLowerCase();
  const phone = capStr(req.body.phone, 20);
  const location = capStr(req.body.location, 300);
  const password = String(req.body.password || '');

  if (!name) return res.status(400).json({ error: 'Full name is required.' });
  if (!emailValid(email)) return res.status(400).json({ error: 'A valid email is required.' });
  if (!phoneValid(phone)) return res.status(400).json({ error: 'Phone must be in +977XXXXXXXXXX format.' });
  if (!location) return res.status(400).json({ error: 'Location is required.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  // One phone, one email — each may hold only one membership.
  if (db.find('members', (m) => m.phone === phone))
    return res.status(409).json({ error: 'This phone number is already registered as a member.' });
  if (db.find('members', (m) => m.email === email))
    return res.status(409).json({ error: 'This email is already registered as a member.' });

  // Phone must be OTP-verified first (same flow used at checkout) — and that
  // verification must still be fresh, not just ever-true (see orders.js's
  // identical fix for the reasoning: `verified` alone never expires on its
  // own, so a stale one could authorize signup indefinitely).
  const otp = db.find('otps', (o) => o.phone === phone);
  if (!otp?.verified || Date.now() > otp.expiresAt)
    return res.status(403).json({ error: 'Phone not verified. Please verify your phone with the OTP first.' });

  const member = {
    id: nanoid(10),
    membershipId: nextMembershipId(),
    name,
    email,
    phone,
    location,
    passwordHash: bcrypt.hashSync(password, 10),
    points: 0,
    profileImage: null,
    redemptions: [],
    createdAt: new Date().toISOString(),
  };
  db.insert('members', member);
  db.remove('otps', (o) => o.phone === phone); // consume it, same as order flow

  const token = signToken({ id: member.id, username: member.membershipId, role: 'member' });
  res.status(201).json({ token, member: publicMember(member) });
});

// POST /api/membership/login  { phone, password }
// Login is by phone (what members actually remember), not the membership ID —
// the membership ID stays as the internal identity (token, points, orders),
// just not something a customer has to memorize to sign in.
router.post('/login', (req, res) => {
  const limit = rateLimit(`member-login:ip:${req.ip}`, { max: 20, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many attempts. Please try again later.' });

  const phone = capStr(req.body.phone, 20);

  // Per-IP alone doesn't stop someone spreading guesses for ONE target phone
  // across many IPs — same gap the forgot-password flow below already closes
  // with a matching per-account limiter (member-forgot:id:...), so this uses
  // the identical pattern rather than inventing a new one.
  const acctLimit = rateLimit(`member-login:phone:${phone}`, { max: 8, windowMs: 15 * 60 * 1000 });
  if (!acctLimit.ok) return res.status(429).json({ error: 'Too many attempts for this account. Please try again later.' });

  const password = String(req.body.password || '');
  const member = db.find('members', (m) => m.phone === phone);
  if (!member || !bcrypt.compareSync(password, member.passwordHash))
    return res.status(401).json({ error: 'Invalid phone number or password.' });

  const token = signToken({ id: member.id, username: member.membershipId, role: 'member' });
  res.json({ token, member: publicMember(member) });
});

// ------------------------------------------------------------------
// Forgot password: prove ownership of the account via a one-time code
// sent to the EMAIL OR PHONE ALREADY ON FILE (never a client-supplied
// contact — that would let anyone hijack an account by claiming a fake
// address). Same 3-step shape as OTP elsewhere: send -> verify -> act.
// ------------------------------------------------------------------
const RESET_TTL_MS = 5 * 60 * 1000; // 5 minutes, matches the OTP TTL elsewhere
const RESET_MAX_ATTEMPTS = 5;

function genResetCode() {
  return String(randomInt(100000, 1000000));
}
function maskEmail(email) {
  const [user, domain] = String(email).split('@');
  if (!domain) return email;
  const shown = user.slice(0, Math.min(2, user.length));
  return `${shown}${'*'.repeat(Math.max(1, user.length - shown.length))}@${domain}`;
}
function maskPhone(phone) {
  // +977XXXXXXXXXX -> +977XX••••••XX
  const cc = phone.slice(0, 4);
  const local = phone.slice(4);
  if (local.length < 4) return `${cc}${'*'.repeat(local.length)}`;
  return `${cc}${local.slice(0, 2)}${'*'.repeat(local.length - 4)}${local.slice(-2)}`;
}

// POST /api/membership/forgot-password  { phone, channel: 'email'|'phone' }
// Found by phone (same as login) rather than membership ID — the resolved
// membershipId is returned to the client so it can carry it through the
// verify/reset steps below, which still key on it internally.
router.post('/forgot-password', asyncHandler(async (req, res) => {
  const limit = rateLimit(`member-forgot:ip:${req.ip}`, { max: 15, windowMs: 60 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many attempts. Please try again later.' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const phone = capStr(body.phone, 20);
  const channel = capStr(body.channel, 10).toLowerCase() === 'phone' ? 'phone' : 'email';
  const member = db.find('members', (m) => m.phone === phone);
  if (!member) return res.status(404).json({ error: 'No membership found with that phone number.' });

  const membershipId = member.membershipId;
  const memberLimit = rateLimit(`member-forgot:id:${membershipId}`, { max: 5, windowMs: 15 * 60 * 1000 });
  if (!memberLimit.ok) return res.status(429).json({ error: 'Too many reset codes requested. Please try again later.' });

  const code = genResetCode();
  const expiresAt = Date.now() + RESET_TTL_MS;
  const existing = db.find('passwordResets', (r) => r.membershipId === membershipId);
  if (existing) db.update('passwordResets', (r) => r.membershipId === membershipId, { code, channel, expiresAt, attempts: 0, verified: false });
  else db.insert('passwordResets', { membershipId, code, channel, expiresAt, attempts: 0, verified: false });

  let sentTo;
  if (channel === 'email') {
    sentTo = maskEmail(member.email);
    try {
      await sendEmail({
        to: member.email,
        subject: 'Reset your Goodwill Drycleaners membership password',
        text: `Your password reset code is ${code}. It is valid for 5 minutes. If you did not request this, please ignore this email.`,
        html: `
          <div style="font-family:system-ui,Arial,sans-serif;max-width:480px;margin:auto">
            <h2 style="color:#1b2f6e;margin-bottom:2px">Goodwill Drycleaners</h2>
            <p style="color:#d95f18;font-weight:600;margin-top:0">Reset your password</p>
            <p>Use this code to reset your membership password:</p>
            <div style="font-size:32px;font-weight:800;letter-spacing:8px;background:#eff6ff;color:#1e3a8a;
                 text-align:center;padding:16px;border-radius:12px;margin:12px 0">${code}</div>
            <p style="color:#64748b;font-size:13px">Valid for 5 minutes. If you didn't request this, you can ignore this email.</p>
          </div>`,
      });
    } catch (err) {
      return res.status(502).json({ error: 'Could not send the email right now. Please try SMS instead.' });
    }
  } else {
    sentTo = maskPhone(member.phone);
    try {
      await sendSms(member.phone, `Your Goodwill Drycleaners password reset code is ${code}. Valid for 5 minutes.`);
    } catch (err) {
      return res.status(502).json({ error: 'Could not send the SMS right now. Please try email instead.' });
    }
  }

  // Same two-condition gate as routes/otp.js — see the full reasoning there
  // for why an absent OTP_PROVIDER must not opt into returning a real code.
  // This one guards a password-reset code, so the stakes are if anything
  // higher: leaking it hands over the account itself, not just a checkout.
  const devHint =
    (process.env.OTP_PROVIDER || '').toLowerCase() === 'mock' && process.env.NODE_ENV !== 'production'
      ? { devCode: code }
      : {};
  res.json({ ok: true, channel, sentTo, membershipId, ...devHint });
}));

// POST /api/membership/forgot-password/verify  { membershipId, code }
router.post('/forgot-password/verify', (req, res) => {
  const membershipId = capStr(req.body.membershipId, 20).toUpperCase();
  const code = capStr(req.body.code, 6);
  const record = db.find('passwordResets', (r) => r.membershipId === membershipId);
  if (!record) return res.status(400).json({ error: 'No reset code requested for this membership.' });
  if (Date.now() > record.expiresAt) return res.status(400).json({ error: 'Code expired. Request a new one.' });
  if (record.attempts >= RESET_MAX_ATTEMPTS)
    return res.status(429).json({ error: 'Too many attempts. Request a new code.' });

  if (record.code !== code) {
    db.update('passwordResets', (r) => r.membershipId === membershipId, { attempts: record.attempts + 1 });
    return res.status(400).json({ error: 'Incorrect code.' });
  }

  db.update('passwordResets', (r) => r.membershipId === membershipId, { verified: true });
  res.json({ ok: true, verified: true });
});

// POST /api/membership/reset-password  { membershipId, newPassword }
// Requires a verified reset record for this membership (from the step above).
router.post('/reset-password', (req, res) => {
  const membershipId = capStr(req.body.membershipId, 20).toUpperCase();
  const newPassword = String(req.body.newPassword || '');
  if (newPassword.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  const record = db.find('passwordResets', (r) => r.membershipId === membershipId);
  if (!record?.verified) return res.status(403).json({ error: 'Please verify your reset code first.' });

  const member = db.find('members', (m) => m.membershipId === membershipId);
  if (!member) return res.status(404).json({ error: 'Membership not found.' });

  db.update('members', (m) => m.membershipId === membershipId, { passwordHash: bcrypt.hashSync(newPassword, 10) });
  db.remove('passwordResets', (r) => r.membershipId === membershipId); // one-time use

  const token = signToken({ id: member.id, username: member.membershipId, role: 'member' });
  res.json({ ok: true, token, member: publicMember(member) });
});

// GET /api/membership/lookup/:id  (public) — name only, used at checkout to
// greet the customer and confirm the ID before they submit their order.
// Rate-limited: membershipId is a small sequential space (GW-M-0001, 0002, …)
// so without a limit here, anyone could enumerate it end to end and harvest
// every member's real name.
router.get('/lookup/:id', (req, res) => {
  const limit = rateLimit(`member-lookup:ip:${req.ip}`, { max: 10, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many lookups. Please try again shortly.' });
  // Sequential IDs (GW-M-0001, 0002, …) are deliberately memorable, not random
  // — so per-IP alone isn't enough to stop a sweep spread across many IPs. A
  // second, global cap bounds the total sweep rate everyone shares, while
  // staying far above what any real customer's own few lookups need.
  const globalLimit = rateLimit('member-lookup:global', { max: 120, windowMs: 15 * 60 * 1000 });
  if (!globalLimit.ok) return res.status(429).json({ error: 'Too many lookups. Please try again shortly.' });

  const id = capStr(req.params.id, 20).toUpperCase();
  const member = db.find('members', (m) => m.membershipId === id);
  if (!member) return res.status(404).json({ error: 'Membership ID not found.' });
  res.json({ name: member.name });
});

// GET /api/membership/lookup-by-phone/:phone  (public) — same idea as above,
// but by phone (what customers actually remember) for the "earn Goodwill
// Points on this order" field at checkout. Same rate-limit reasoning.
router.get('/lookup-by-phone/:phone', (req, res) => {
  const limit = rateLimit(`member-lookup:ip:${req.ip}`, { max: 10, windowMs: 15 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many lookups. Please try again shortly.' });
  const globalLimit = rateLimit('member-lookup:global', { max: 120, windowMs: 15 * 60 * 1000 });
  if (!globalLimit.ok) return res.status(429).json({ error: 'Too many lookups. Please try again shortly.' });

  const phone = capStr(req.params.phone, 20);
  const member = db.find('members', (m) => m.phone === phone);
  if (!member) return res.status(404).json({ error: 'No membership found with that phone number.' });
  res.json({ name: member.name });
});

const MAX_DASHBOARD_ORDERS = 50;

// GET /api/membership/me  -> dashboard: profile + order history.
// Matched by the member's own phone number (same phone they log in with) —
// not by membershipId — so every order they've ever placed shows up here,
// including ones where they forgot to enter their membership phone at
// checkout. This list itself stays lightweight (no amounts, just status and
// points) — clicking through to a specific order's bill is a deliberate,
// separate action on the invoice page, not something shown eagerly here.
router.get('/me', requireMember, (req, res) => {
  const member = db.find('members', (m) => m.membershipId === req.user.username);
  if (!member) return res.status(404).json({ error: 'Membership not found.' });

  const orders = db.orders
    .getByPhone(member.phone)
    .slice(0, MAX_DASHBOARD_ORDERS)
    .map((o) => ({
      id: o.id,
      status: o.status,
      pointsEarned: o.pointsEarned,
      createdAt: o.createdAt,
    }));

  res.json({
    member: publicMember(member),
    orders,
    redemptions: [...member.redemptions].reverse(),
    ...redeemLimitsFor(member),
  });
});

// PATCH /api/membership/profile-image  { dataUrl }
router.patch('/profile-image', requireMember, (req, res) => {
  try {
    const url = saveProfileImage(req.body?.dataUrl);
    db.update('members', (m) => m.membershipId === req.user.username, { profileImage: url });
    res.json({ url });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

const redeemCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 8);
const MIN_REDEEM = 50;
const DAILY_REDEEM_CAP = 700; // points per calendar day (UTC), across all redemptions that day
const NPR_PER_10_POINTS = 20; // 10 points = Rs. 20 discount

const todayStr = () => new Date().toISOString().slice(0, 10);

function redeemLimitsFor(member) {
  const today = todayStr();
  const todaysRedeemed = (member.redemptions || [])
    .filter((r) => r.createdAt.slice(0, 10) === today)
    .reduce((s, r) => s + r.points, 0);
  return { todaysRedeemed, remainingToday: Math.max(0, DAILY_REDEEM_CAP - todaysRedeemed) };
}

// POST /api/membership/redeem  { points } -> converts points into a discount
// code (50–700 points per day). The frontend applies the resulting discount
// automatically on the member's next order — see routes/orders.js.
router.post('/redeem', requireMember, (req, res) => {
  const points = Math.floor(Number(req.body.points));
  if (!Number.isFinite(points) || points < MIN_REDEEM || points > DAILY_REDEEM_CAP)
    return res.status(400).json({ error: `You can redeem between ${MIN_REDEEM} and ${DAILY_REDEEM_CAP} points per day.` });

  const member = db.find('members', (m) => m.membershipId === req.user.username);
  if (!member) return res.status(404).json({ error: 'Membership not found.' });
  if (points > (member.points || 0))
    return res.status(400).json({ error: `You only have ${member.points} points available.` });

  const { remainingToday } = redeemLimitsFor(member);
  if (points > remainingToday) {
    return res.status(400).json({
      error: remainingToday > 0
        ? `You can redeem up to ${remainingToday} more points today (daily limit ${DAILY_REDEEM_CAP}).`
        : `You've reached today's redeem limit of ${DAILY_REDEEM_CAP} points. Try again tomorrow.`,
    });
  }

  const discountNPR = Math.round((points / 10) * NPR_PER_10_POINTS);
  const redemption = { code: redeemCode(), points, discountNPR, used: false, createdAt: new Date().toISOString() };
  const redemptions = [...(member.redemptions || []), redemption];
  const remainingPoints = Math.round(((member.points || 0) - points) * 100) / 100;

  db.update('members', (m) => m.membershipId === member.membershipId, { points: remainingPoints, redemptions });
  res.status(201).json({ ...redemption, remainingPoints, remainingToday: remainingToday - points });
});

export default router;
