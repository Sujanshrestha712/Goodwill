// Admin-managed payment methods shown to customers at checkout: eSewa/Khalti
// QR images, plus bank transfer (account details + an optional QR). GET is
// public (the checkout page needs it); upload/remove require an admin token.
import { Router } from 'express';
import db from '../db.js';
import { requireAdmin } from '../middleware/auth.js';
import { saveQrImage, deleteUploadedFile } from '../services/uploads.js';

const router = Router();
const METHODS = ['esewa', 'khalti', 'bank'];

// GET /api/payment-qr  (public)
// -> { esewa: url|null, khalti: url|null, bank: { url, bankName, accountName, accountNumber, branch, updatedAt } }
router.get('/', (req, res) => {
  const out = {};
  for (const method of METHODS) {
    const row = db.find('paymentQr', (r) => r.method === method);
    if (method === 'bank') {
      out.bank = {
        url: row?.url || null,
        bankName: row?.bankName || '',
        accountName: row?.accountName || '',
        accountNumber: row?.accountNumber || '',
        branch: row?.branch || '',
        updatedAt: row?.updatedAt || null,
      };
    } else {
      out[method] = row?.url || null;
    }
  }
  res.json(out);
});

// PUT /api/payment-qr/:method  (admin)
// esewa/khalti: { dataUrl }               — QR image is required.
// bank:         { bankName, accountName, accountNumber, branch?, dataUrl?, removeQr? }
//               — QR image is optional; dataUrl replaces it, removeQr clears it.
router.put('/:method', requireAdmin, (req, res) => {
  const method = req.params.method;
  if (!METHODS.includes(method)) return res.status(400).json({ error: 'Unknown payment method.' });

  const existing = db.find('paymentQr', (r) => r.method === method);
  let url = existing?.url || null;

  if (req.body?.dataUrl) {
    try {
      url = saveQrImage(req.body.dataUrl);
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    if (existing?.url) deleteUploadedFile(existing.url); // replace, don't accumulate orphaned files
  } else if (method === 'bank' && req.body?.removeQr && existing?.url) {
    deleteUploadedFile(existing.url);
    url = null;
  } else if (method !== 'bank') {
    return res.status(400).json({ error: 'A QR image is required.' });
  }

  const doc = { method, url, updatedAt: new Date().toISOString() };

  if (method === 'bank') {
    const bankName = String(req.body?.bankName || '').trim();
    const accountName = String(req.body?.accountName || '').trim();
    const accountNumber = String(req.body?.accountNumber || '').trim();
    const branch = String(req.body?.branch || '').trim();
    if (!bankName || !accountName || !accountNumber) {
      return res.status(400).json({ error: 'Bank name, account name and account number are required.' });
    }
    if (bankName.length > 100 || accountName.length > 100 || accountNumber.length > 40 || branch.length > 100) {
      return res.status(400).json({ error: 'One of the fields is too long.' });
    }
    Object.assign(doc, { bankName, accountName, accountNumber, branch });
  }

  if (existing) db.update('paymentQr', (r) => r.method === method, doc);
  else db.insert('paymentQr', doc);

  res.status(201).json(doc);
});

// DELETE /api/payment-qr/:method  (admin) -> clears it entirely (QR + any bank details)
router.delete('/:method', requireAdmin, (req, res) => {
  const method = req.params.method;
  if (!METHODS.includes(method)) return res.status(400).json({ error: 'Unknown payment method.' });

  const existing = db.find('paymentQr', (r) => r.method === method);
  if (!existing) return res.status(404).json({ error: 'Nothing set for this method yet.' });

  if (existing.url) deleteUploadedFile(existing.url);
  db.remove('paymentQr', (r) => r.method === method);
  res.json({ ok: true });
});

export default router;
