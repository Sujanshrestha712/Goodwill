// Stores customer payment screenshots as files on disk (the JSON "database"
// should not hold large base64 blobs). Files get random, non-guessable names.
import { writeFileSync, existsSync, mkdirSync, unlinkSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { nanoid } from 'nanoid';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const UPLOADS_DIR = join(__dirname, '..', 'uploads');

const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };

// The data-URL prefix only says what a client *claims* the bytes are — it's
// trivial to label arbitrary content as "image/png". Checking the file's own
// magic bytes confirms the decoded content actually starts like a real image
// of the claimed type, independent of whatever the client's MIME string says.
function matchesMagicBytes(buf, mime) {
  const bytes = (...vals) => vals.every((v, i) => buf[i] === v);
  if (mime === 'image/png') return buf.length >= 8 && bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (mime === 'image/jpeg' || mime === 'image/jpg') return buf.length >= 3 && bytes(0xff, 0xd8, 0xff);
  if (mime === 'image/webp')
    return buf.length >= 12 && bytes(0x52, 0x49, 0x46, 0x46) && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50; // "RIFF"...."WEBP"
  return false;
}

// Shared validate-and-write core for every image upload kind below — they
// differ only in filename prefix, size cap, and the noun used in the error
// message, so this is the one place that actually parses/checks/saves.
function saveImage(dataUrl, { prefix, maxBytes, label }) {
  const m = /^data:(image\/(?:png|jpe?g|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || ''));
  if (!m) throw new Error(`Invalid image. Upload a PNG, JPG or WEBP ${label}.`);
  const mime = m[1].toLowerCase();
  const ext = MIME_EXT[mime] || 'png';
  const buf = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
  if (buf.length === 0) throw new Error('The image is empty.');
  if (buf.length > maxBytes) throw new Error(`Image is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB).`);
  if (!matchesMagicBytes(buf, mime)) throw new Error(`That file doesn't look like a real ${label} — please upload an actual PNG, JPG or WEBP image.`);

  if (!existsSync(UPLOADS_DIR)) mkdirSync(UPLOADS_DIR, { recursive: true });
  const name = `${prefix}_${nanoid(20)}.${ext}`;
  writeFileSync(join(UPLOADS_DIR, name), buf);
  return `/uploads/${name}`;
}

// Accepts a data URL (data:image/...;base64,....), validates type + size,
// writes it out, and returns the public path (/uploads/<name>).
export function savePaymentProof(dataUrl) {
  return saveImage(dataUrl, { prefix: 'pay', maxBytes: 3 * 1024 * 1024, label: 'screenshot' });
}

// Only paths we issued are accepted back on the order (defends against a client
// pointing proofUrl at an arbitrary value).
export const PROOF_URL_RE = /^\/uploads\/pay_[A-Za-z0-9_-]{20}\.(png|jpg|webp)$/;

// Same validation as savePaymentProof but a distinct filename prefix + smaller
// size cap, for member dashboard profile pictures.
export function saveProfileImage(dataUrl) {
  return saveImage(dataUrl, { prefix: 'profile', maxBytes: 2 * 1024 * 1024, label: 'photo' });
}

// Admin-uploaded payment QR (eSewa/Khalti). Same validation, its own prefix.
export function saveQrImage(dataUrl) {
  return saveImage(dataUrl, { prefix: 'qr', maxBytes: 2 * 1024 * 1024, label: 'QR code' });
}

// Admin-uploaded catalog photo for a service item, so the shop can put a real
// picture on an item from the admin page instead of hunting for a URL to paste.
export function saveItemImage(dataUrl) {
  return saveImage(dataUrl, { prefix: 'item', maxBytes: 3 * 1024 * 1024, label: 'photo' });
}

// Only a file we issued can be deleted as an item's old image — so replacing
// or deleting an item can never be used to unlink someone else's upload.
export const ITEM_IMAGE_URL_RE = /^\/uploads\/item_[A-Za-z0-9_-]{20}\.(png|jpg|webp)$/;

// Delivery-staff condition/damage photo, attached to an order for the shop's
// (and customer's) records.
export function saveDeliveryPhoto(dataUrl) {
  return saveImage(dataUrl, { prefix: 'photo', maxBytes: 3 * 1024 * 1024, label: 'photo' });
}

export const DELIVERY_PHOTO_URL_RE = /^\/uploads\/photo_[A-Za-z0-9_-]{20}\.(png|jpg|webp)$/;

// Customer's signature, captured on the delivery guy's device at drop-off —
// proof of delivery. Small line-art canvas export, so a much lower size cap
// than a real photo is plenty.
export function saveSignature(dataUrl) {
  return saveImage(dataUrl, { prefix: 'sig', maxBytes: 1024 * 1024, label: 'signature' });
}

export const SIGNATURE_URL_RE = /^\/uploads\/sig_[A-Za-z0-9_-]{20}\.(png|jpg|webp)$/;

// Deletes a previously-saved uploaded file by its public /uploads/... path.
// Safe to call on a non-existent file (e.g. already removed).
export function deleteUploadedFile(publicPath) {
  const name = String(publicPath || '').replace(/^\/uploads\//, '');
  if (!/^[A-Za-z0-9_-]+\.(png|jpg|webp)$/.test(name)) return; // only ever touch files we issued
  try { unlinkSync(join(UPLOADS_DIR, name)); } catch { /* already gone, fine */ }
}
