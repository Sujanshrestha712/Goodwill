import { Router } from 'express';
import { nanoid } from 'nanoid';
import db from '../db.js';
import { requireAdmin } from '../middleware/auth.js';
import { saveItemImage, deleteUploadedFile, ITEM_IMAGE_URL_RE } from '../services/uploads.js';

const router = Router();

// An item's image is rendered straight into an <img src> on the public site,
// so the field can't be a free-for-all string: "javascript:..." and
// "data:text/html,..." are both valid strings and neither is a picture. Three
// shapes are allowed and nothing else:
//   - '' .......................... no image
//   - /uploads/item_<id>.<ext> .... uploaded here through the admin page
//   - /items/<name>.<ext> ......... a photo bundled with the frontend build
//   - https://... ................. an external host, for anything hosted
//                                   elsewhere (http:// is refused: a mixed
//                                   -content image is blocked by the browser
//                                   anyway, so it would only ever show broken)
const STATIC_ITEM_IMAGE_RE = /^\/items\/[A-Za-z0-9._-]+\.(png|jpe?g|webp|svg)$/i;
function validImageValue(value) {
  const v = String(value ?? '').trim();
  if (v === '') return '';
  if (ITEM_IMAGE_URL_RE.test(v) || STATIC_ITEM_IMAGE_RE.test(v)) return v;
  if (/^https:\/\/[^\s"'<>]+$/i.test(v) && v.length <= 500) return v;
  return null; // caller turns this into a 400
}

// Shared by create and update: an admin either uploads a file (imageDataUrl)
// or supplies a path/URL. Returns the value to store, and the old uploaded
// file to delete once the write has succeeded.
function resolveImage(body, existing) {
  if (body.imageDataUrl) {
    const url = saveItemImage(body.imageDataUrl); // throws -> 400
    const previous = existing?.image;
    return { image: url, orphan: ITEM_IMAGE_URL_RE.test(String(previous || '')) ? previous : null };
  }
  if (!('image' in body)) return { image: undefined, orphan: null };

  const image = validImageValue(body.image);
  if (image === null) throw new Error('Image must be an uploaded file or an https:// address.');
  const previous = existing?.image;
  const orphan = image !== previous && ITEM_IMAGE_URL_RE.test(String(previous || '')) ? previous : null;
  return { image, orphan };
}

// Some items (e.g. a Lehenga) can't be priced from the catalog alone — the
// real charge depends on the fabric's condition/embellishment, only knowable
// when the piece is actually handled. Those are 'range' items: priceMin/Max
// instead of a single priceNPR. priceNPR is still kept in sync as the range's
// midpoint, so any code that just reads priceNPR (without being range-aware)
// gets a sensible number instead of undefined.
function computeDoc(body, existing) {
  const priceType = body.priceType === 'range' ? 'range' : 'fixed';
  const doc = { priceType };
  if (priceType === 'range') {
    const priceMin = Number(body.priceMin);
    const priceMax = Number(body.priceMax);
    if (!Number.isFinite(priceMin) || !Number.isFinite(priceMax) || priceMin <= 0 || priceMax <= priceMin) {
      throw new Error('For a range-priced item, priceMax must be greater than priceMin (both positive numbers).');
    }
    doc.priceMin = priceMin;
    doc.priceMax = priceMax;
    doc.priceNPR = Math.round((priceMin + priceMax) / 2);
  } else {
    const priceNPR = Number(body.priceNPR);
    if (!Number.isFinite(priceNPR) || priceNPR <= 0) throw new Error('priceNPR must be a positive number.');
    doc.priceNPR = priceNPR;
    doc.priceMin = null;
    doc.priceMax = null;
  }
  return doc;
}

// Real, non-empty text — the public listing below sorts by both category and
// name, and a non-string value (e.g. a category accidentally saved as a
// number) has no .localeCompare method, which crashes that endpoint for
// every visitor until the bad row is fixed. Validated at creation/update so
// a bad value can't reach the database in the first place (see POST/PUT
// below); String(v ?? '') in the sort below is a second, independent line of
// defense so a legacy or otherwise-malformed row still can't crash the
// public read path.
function validText(v, max) {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim().slice(0, max) : null;
}

// PUBLIC: list active catalog items (grouped-friendly, sorted by category)
router.get('/', (req, res) => {
  const items = db
    .filter('items', (i) => i.active !== false)
    .sort((a, b) => String(a.category ?? '').localeCompare(String(b.category ?? '')) || String(a.name ?? '').localeCompare(String(b.name ?? '')));
  res.json(items);
});

// ADMIN: full list (including inactive)
router.get('/all', requireAdmin, (req, res) => {
  res.json(db.all('items'));
});

// ADMIN: create
router.post('/', requireAdmin, (req, res) => {
  const { unit, quickService } = req.body;
  const name = validText(req.body.name, 80);
  const category = validText(req.body.category, 60);
  if (!name || !category) return res.status(400).json({ error: 'name and category are required and must be text.' });

  let priceDoc;
  let picked;
  try {
    priceDoc = computeDoc(req.body);
    picked = resolveImage(req.body, null);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }

  const item = {
    id: nanoid(10),
    name,
    category,
    ...priceDoc,
    image: picked.image ?? '',
    unit: unit || 'piece',
    active: true,
    quickService: quickService === true,
    createdAt: new Date().toISOString(),
  };
  db.insert('items', item);
  res.status(201).json(item);
});

// ADMIN: update
router.put('/:id', requireAdmin, (req, res) => {
  const existing = db.find('items', (i) => i.id === req.params.id);
  if (!existing) return res.status(404).json({ error: 'Item not found' });

  if ('name' in req.body && !validText(req.body.name, 80))
    return res.status(400).json({ error: 'name must be non-empty text.' });
  if ('category' in req.body && !validText(req.body.category, 60))
    return res.status(400).json({ error: 'category must be non-empty text.' });

  // Whitelist updatable fields (no mass-assignment of id/createdAt/etc.).
  const ALLOWED = ['name', 'category', 'unit', 'active', 'quickService'];
  const BOOLEAN_FIELDS = ['active', 'quickService'];
  const STRING_FIELDS = ['name', 'category'];
  const patch = {};
  for (const k of ALLOWED) {
    if (!(k in req.body)) continue;
    if (BOOLEAN_FIELDS.includes(k)) patch[k] = req.body[k] === true;
    else if (STRING_FIELDS.includes(k)) patch[k] = validText(req.body[k], k === 'name' ? 80 : 60);
    else patch[k] = req.body[k];
  }

  // Price fields are re-derived together whenever any of them are touched,
  // so a fixed item can't end up with a stale priceMin/Max or vice versa.
  if ('priceType' in req.body || 'priceNPR' in req.body || 'priceMin' in req.body || 'priceMax' in req.body) {
    try {
      Object.assign(patch, computeDoc({ ...existing, ...req.body }));
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  }

  // Image last, because it can write a file: if anything above rejects the
  // request we must not have left a new upload behind on disk.
  let picked;
  try {
    picked = resolveImage(req.body, existing);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  if (picked.image !== undefined) patch.image = picked.image;

  const updated = db.update('items', (i) => i.id === req.params.id, patch);
  // Only once the new value is safely stored, so a failed write can never
  // leave the item pointing at a file that has just been deleted.
  if (picked.orphan) deleteUploadedFile(picked.orphan);
  res.json(updated);
});

// ADMIN: delete
router.delete('/:id', requireAdmin, (req, res) => {
  const existing = db.find('items', (i) => i.id === req.params.id);
  const removed = db.remove('items', (i) => i.id === req.params.id);
  if (!removed) return res.status(404).json({ error: 'Item not found' });
  // Don't leave the photo behind as an orphan nobody can reach or clean up.
  if (ITEM_IMAGE_URL_RE.test(String(existing?.image || ''))) deleteUploadedFile(existing.image);
  res.json({ ok: true });
});

export default router;
