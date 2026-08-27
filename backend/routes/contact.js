import { Router } from 'express';
import { nanoid } from 'nanoid';
import db from '../db.js';
import { notifyNewInquiry } from '../services/notify.js';
import { rateLimit } from '../services/ratelimit.js';
import { asyncHandler } from '../middleware/asyncHandler.js';

const router = Router();
const capStr = (v, max) => String(v ?? '').trim().slice(0, max);

// POST /api/contact  { name, phone, message }  (public)
router.post('/', asyncHandler(async (req, res) => {
  const limit = rateLimit(`contact:ip:${req.ip}`, { max: 10, windowMs: 60 * 60 * 1000 });
  if (!limit.ok) return res.status(429).json({ error: 'Too many messages sent. Please try again later.' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const name = capStr(body.name, 80);
  const phone = capStr(body.phone, 20);
  const message = capStr(body.message, 2000);

  if (!name) return res.status(400).json({ error: 'Please enter your name.' });
  if (!/^\+977\d{10}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid Nepal phone: +977 followed by 10 digits.' });
  if (!message) return res.status(400).json({ error: 'Please enter a message.' });

  const inquiry = { id: nanoid(10), name, phone, message, read: false, createdAt: new Date().toISOString() };
  db.insert('inquiries', inquiry);

  // Notify the shop by email. Don't block the response on it.
  notifyNewInquiry(inquiry).catch((e) => console.error('[contact] notify error:', e.message));

  res.status(201).json({ ok: true });
}));

export default router;
