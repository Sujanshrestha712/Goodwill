import { Router } from 'express';
import bcrypt from 'bcryptjs';
import db from '../db.js';
import { signToken, requireAuth } from '../middleware/auth.js';
import { rateLimit } from '../services/ratelimit.js';

const router = Router();

// POST /api/auth/login  { username, password }  — gates the admin AND delivery
// portals, so it's brute-force-limited on both IP and username (mirrors the
// OTP endpoint's dual-layer approach, since this guards far more than SMS cost).
router.post('/login', (req, res) => {
  const { username, password } = req.body;

  const ipLimit = rateLimit(`login:ip:${req.ip}`, { max: 10, windowMs: 15 * 60 * 1000 });
  if (!ipLimit.ok) return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
  const userLimit = rateLimit(`login:user:${String(username || '').toLowerCase()}`, { max: 6, windowMs: 15 * 60 * 1000 });
  if (!userLimit.ok) return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });

  const admin = db.find('adminUsers', (u) => u.username === username);
  if (!admin || !bcrypt.compareSync(password || '', admin.passwordHash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  const token = signToken(admin);
  res.json({ token, admin: { id: admin.id, username: admin.username, role: admin.role } });
});

// GET /api/auth/me  (verify token still valid — any signed-in staff)
router.get('/me', requireAuth, (req, res) => {
  res.json({ admin: req.admin });
});

export default router;
