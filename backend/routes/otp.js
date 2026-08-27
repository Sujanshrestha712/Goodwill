import { Router } from 'express';
import { randomInt } from 'crypto';
import db from '../db.js';
import { sendSms, sendOtpViaNepalOtp } from '../services/sms.js';
import { sendEmail } from '../services/email.js';
import { rateLimit } from '../services/ratelimit.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_ATTEMPTS = 5;

function genCode() {
  return String(randomInt(100000, 1000000)); // cryptographically-strong 6 digits
}

// Verification-code email sent to the customer (separate from the owner order alert).
function otpEmail(code) {
  return {
    subject: 'Your Goodwill Drycleaners verification code',
    text: `Your Goodwill Drycleaners verification code is ${code}. It is valid for 5 minutes. If you did not request this, please ignore this email.`,
    html: `
      <div style="font-family:system-ui,Arial,sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#1d4ed8;margin-bottom:2px">Goodwill Drycleaners</h2>
        <p style="color:#f97316;font-weight:600;margin-top:0">Verify your phone number</p>
        <p>Use this code to confirm your order:</p>
        <div style="font-size:32px;font-weight:800;letter-spacing:8px;background:#eff6ff;color:#1e3a8a;
             text-align:center;padding:16px;border-radius:12px;margin:12px 0">${code}</div>
        <p style="color:#64748b;font-size:13px">This code is valid for 5 minutes. If you didn't request it, you can ignore this email.</p>
      </div>`,
  };
}

// POST /api/otp/send  { phone, email?, channel } -> sends the code through the
// customer's chosen channel only ('sms' or 'email'; defaults to 'sms').
router.post('/send', asyncHandler(async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim();
  const channel = String(body.channel || 'sms').toLowerCase() === 'email' ? 'email' : 'sms';
  const emailIsValid = /^\S+@\S+\.\S+$/.test(email);

  if (!/^\+977\d{10}$/.test(phone)) {
    return res.status(400).json({ error: 'Enter a valid Nepal phone (+977 followed by 10 digits).' });
  }
  if (channel === 'email' && !emailIsValid) {
    return res.status(400).json({ error: 'Enter a valid email address to receive the OTP by email.' });
  }

  // Rate limit to stop SMS-bombing / brute force (per IP and per phone number).
  const ipLimit = rateLimit(`otp:ip:${req.ip}`, { max: 20, windowMs: 15 * 60 * 1000 });
  if (!ipLimit.ok)
    return res.status(429).json({ error: 'Too many requests. Please try again in a little while.' });
  const phoneLimit = rateLimit(`otp:phone:${phone}`, { max: 5, windowMs: 15 * 60 * 1000 });
  if (!phoneLimit.ok)
    return res.status(429).json({ error: 'Too many codes requested for this number. Try again later.' });

  // Block check
  const customer = db.find('customers', (c) => c.phone === phone);
  if (customer?.blocked) {
    return res.status(403).json({ error: 'This phone number has been blocked. Please contact the shop.' });
  }

  // Opportunistic cleanup — piggybacks on normal traffic instead of a
  // separate cron job, so the table doesn't grow by one permanent row for
  // every phone number that ever requested a code.
  db.remove('otps', (o) => o.expiresAt < Date.now());

  const code = genCode();
  const expiresAt = Date.now() + OTP_TTL_MS;

  const existing = db.find('otps', (o) => o.phone === phone);
  if (existing) {
    db.update('otps', (o) => o.phone === phone, { code, expiresAt, attempts: 0, verified: false });
  } else {
    db.insert('otps', { phone, code, expiresAt, attempts: 0, verified: false });
  }

  // Deliver through exactly the channel the customer picked — not both.
  let smsSent = false;
  let emailSent = false;
  if (channel === 'sms') {
    try {
      // NepalOTP, when configured, takes over just this one call site — every
      // other SMS (order-status updates, password-reset codes) still goes
      // through the existing OTP_PROVIDER-driven sendSms() below untouched.
      if (process.env.NEPALOTP_API_KEY) {
        await sendOtpViaNepalOtp(phone, code);
      } else {
        await sendSms(phone, `Your Goodwill Drycleaners verification code is ${code}. Valid for 5 minutes.`);
      }
      smsSent = true;
    } catch (err) {
      console.error('[otp] sms send failed:', err.message);
      return res.status(502).json({ error: 'Could not send the SMS right now. Please try email instead.' });
    }
  } else {
    try {
      await sendEmail({ to: email, ...otpEmail(code) });
      emailSent = true;
    } catch (err) {
      console.error('[otp] email send failed:', err.message);
      return res.status(502).json({ error: 'Could not send the email right now. Please try SMS instead.' });
    }
  }

  // In mock mode we also return the code so you can test without a real SMS/email.
  const devHint = (process.env.OTP_PROVIDER || 'mock').toLowerCase() === 'mock' ? { devCode: code } : {};
  res.json({ ok: true, message: 'OTP sent', channel, channels: { sms: smsSent, email: emailSent }, ...devHint });
}));

// POST /api/otp/verify  { phone, code }
router.post('/verify', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const phone = String(body.phone || '').trim();
  const code = String(body.code || '').trim();
  const record = db.find('otps', (o) => o.phone === phone);
  if (!record) return res.status(400).json({ error: 'No OTP requested for this number.' });
  if (Date.now() > record.expiresAt) return res.status(400).json({ error: 'OTP expired. Request a new one.' });
  if (record.attempts >= MAX_ATTEMPTS)
    return res.status(429).json({ error: 'Too many attempts. Request a new OTP.' });

  if (record.code !== code) {
    db.update('otps', (o) => o.phone === phone, { attempts: record.attempts + 1 });
    return res.status(400).json({ error: 'Incorrect code.' });
  }

  db.update('otps', (o) => o.phone === phone, { verified: true });
  res.json({ ok: true, verified: true });
});

export default router;
