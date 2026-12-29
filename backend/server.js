import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

import itemsRouter from './routes/items.js';
import ordersRouter from './routes/orders.js';
import authRouter from './routes/auth.js';
import otpRouter from './routes/otp.js';
import adminRouter from './routes/admin.js';
import deliveryRouter from './routes/delivery.js';
import membershipRouter from './routes/membership.js';
import contactRouter from './routes/contact.js';
import paymentQrRouter from './routes/paymentqr.js';
import { UPLOADS_DIR } from './services/uploads.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT || 4000;

// Fail fast if the JWT secret is missing or left at a known/weak default —
// otherwise admin tokens could be forged. Deliberately NOT gated on
// isProd/NODE_ENV: the same reasoning as TRUST_PROXY above applies here too
// — "is this labeled production" says nothing about "is this reachable from
// the internet right now," and a weak secret is dangerous the moment it is,
// regardless of the label. Set a real JWT_SECRET in .env even for local dev.
const JWT_SECRET = process.env.JWT_SECRET || '';
const weakSecret =
  JWT_SECRET.length < 16 ||
  ['change-this-to-a-long-random-secret', 'dev-secret-change-me'].includes(JWT_SECRET);
if (weakSecret) {
  console.error('FATAL: set a strong JWT_SECRET (16+ random chars) in .env before starting the server.');
  process.exit(1);
}

// A NepalOTP SANDBOX key (npot_test_...) always texts the fixed code 123456
// no matter which code we ask it to send (see routes/otp.js, which matches
// the code it stores to that fixed value so /verify can still succeed).
// That makes phone verification — the ONLY gate on order creation and on
// membership signup — something anyone can walk straight through for any
// phone number they don't own. Unlike JWT_SECRET above, a sandbox key has a
// legitimate use (testing on one is the entire point), so this can't refuse
// to boot unconditionally the way a weak secret does. It refuses where the
// consequence is real, and is otherwise impossible to miss at startup.
if ((process.env.NEPALOTP_API_KEY || '').startsWith('npot_test_')) {
  if (process.env.NODE_ENV === 'production') {
    console.error(
      'FATAL: NEPALOTP_API_KEY is a sandbox key (npot_test_...), which fixes every SMS OTP to 123456 — ' +
        'anyone could verify any phone number and place orders or sign up as its owner. ' +
        'Switch to a live npot_live_ key before starting in production.'
    );
    process.exit(1);
  }
  console.warn('\n\u26a0\ufe0f  NEPALOTP_API_KEY is a SANDBOX key: every SMS OTP is the fixed code 123456.');
  console.warn('   Phone verification is effectively open on this instance — anyone can verify any');
  console.warn('   number, so do not expose it to the internet. Use a live npot_live_ key for that.\n');
}

// Whether to trust X-Forwarded-For for req.ip (and therefore every IP-based
// rate limiter) is its own explicit setting — deliberately NOT tied to
// NODE_ENV. Those are two different facts: "is this a real deployment" says
// nothing about "is there actually a reverse proxy in front of this process
// that sanitizes/sets X-Forwarded-For itself." Getting this wrong in either
// direction is a real security issue: on without a real proxy lets any client
// spoof their own IP (via a fake X-Forwarded-For header) and walk straight
// through every rate limiter in the app; off with a real proxy in front makes
// every rate limiter see the proxy's one IP for all visitors combined. Only
// set TRUST_PROXY=true once you've confirmed the actual deployment puts a
// proxy (nginx, Cloudflare, a PaaS's edge, etc.) in front that can be trusted
// to set that header correctly — never flip it "just because it's production."
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

const origins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim());

app.use(cors({ origin: origins, credentials: true }));

// A little larger than 1mb to accommodate a compressed payment screenshot
// (uploads are additionally capped to 3MB after base64-decoding).
app.use(express.json({ limit: '5mb' }));

// Minimal hardening headers (no extra dependency).
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  next();
});

// Simple request log
app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()}  ${req.method} ${req.url}`);
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'goodwill-drycleaners' }));

// Payment screenshots (random, non-enumerable filenames).
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '1h', index: false }));

app.use('/api/items', itemsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/auth', authRouter);
app.use('/api/otp', otpRouter);
app.use('/api/admin', adminRouter);
app.use('/api/delivery', deliveryRouter);
app.use('/api/membership', membershipRouter);
app.use('/api/contact', contactRouter);
app.use('/api/payment-qr', paymentQrRouter);

// Serve the built frontend if it exists (so the whole app runs on one origin —
// handy for `npm run build` + a single-process deploy). Dev still uses Vite.
const DIST = join(__dirname, '..', 'frontend', 'dist');
if (existsSync(join(DIST, 'index.html'))) {
  app.use(express.static(DIST));
  // SPA fallback for any non-API, non-uploads route.
  app.get(/^(?!\/(api|uploads)\/).*/, (_req, res) => res.sendFile(join(DIST, 'index.html')));
  console.log('   Serving built frontend from frontend/dist');
}

// 404 + error handlers
app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, _req, res, _next) => {
  // A malformed request body (bad JSON syntax) is a client mistake, not a
  // server fault — body-parser flags it this way so it doesn't get lumped
  // in with real 500s and pollute error-rate monitoring.
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: 'Invalid JSON in request body.' });
  }
  // Likewise a body over express.json's limit: that is someone sending a
  // photo straight off a phone camera, not a fault here. Reported as a 500 it
  // reached the uploader as "something went wrong", which gives them nothing
  // to act on — the per-upload size checks in services/uploads.js never get a
  // chance to produce their own message, because the body is refused first.
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That file is too large. Please use a smaller image (under about 3 MB).' });
  }
  // A malformed percent-encoded URL segment (e.g. a bad %-sequence in a path
  // param) throws here too — Express decodes route params before a handler
  // ever runs, so this is a client mistake in the URL, not a server fault.
  if (err instanceof URIError) {
    return res.status(400).json({ error: 'Invalid URL encoding.' });
  }
  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

// Last-resort safety net: an async route handler that isn't wrapped in
// asyncHandler (see middleware/asyncHandler.js) would otherwise crash the
// entire process on Node's default unhandled-rejection behavior, taking
// down every user's request at once instead of just the one that failed.
// This keeps that outcome to "logged and ignored" instead of "outage."
process.on('unhandledRejection', (err) => {
  console.error('[unhandled rejection]', err);
});

app.listen(PORT, () => {
  console.log(`\n🧺 Goodwill Drycleaners API running on http://localhost:${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/api/health`);
  console.log(`   OTP provider: ${process.env.OTP_PROVIDER || 'mock'} | Email: ${process.env.EMAIL_PROVIDER || 'mock'} | WhatsApp: ${process.env.WHATSAPP_PROVIDER || 'mock'}\n`);
});
