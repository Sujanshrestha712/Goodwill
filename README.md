# 🧺 Goodwill Drycleaners — Full-Stack Website

A complete dry cleaning / laundry booking platform for **Goodwill Drycleaners**, Nepal.
Customers browse a catalog, add items to a cart, set pickup & delivery locations on a map,
verify their phone with an OTP, pay via **eSewa / Khalti / Cash on Delivery**, and track their
order live. Shop owners get a protected **admin panel** to manage everything.

All prices are in **Nepalese Rupees (NPR / Rs.)**.

---

## ✨ Features

**Customer site**
- Modern animated homepage (hero, services, testimonials, CTA) in a blue + orange theme
- E-commerce style booking: categories, item images, quantity, cart, checkout
- Pickup & delivery **map picker** (Leaflet + OpenStreetMap — no API key) with address search + pin drop + "use my location"
- **Phone OTP verification** at checkout (anti-fraud)
- Order **review screen** before final submit
- Payment: **eSewa / Khalti by QR + payment-screenshot upload**, or Cash on Delivery
  (no gateway integration — online payers scan the shop QR, upload a screenshot,
  and the shop verifies it in the admin panel; COD skips this)
- Unique **Order ID + Bill number**, printable **invoice**, and live **order tracking**

**Admin panel** (`/admin`, login-protected)
- Dashboard: total/pending orders, revenue in NPR, status breakdown
- Orders table with search + filter by date/status/name, expandable details, live status updates
- **Route map** of all active pickup/delivery locations
- Catalog CRUD (add/edit/delete items & NPR prices)
- Customer history + **reliability score** + block/unblock phone numbers

**Notifications** (on every new order)
- Email to the shop owner
- WhatsApp to the shop owner numbers
- All run in **mock mode** (printed to the backend console) until you add real credentials

---

## 🗂️ Project Structure

```
goodwill/
├── backend/                 Node.js + Express API
│   ├── server.js            App entry point
│   ├── db.js                SQLite database layer (via Node's built-in node:sqlite)
│   ├── seed.js              Seeds admin user + starter catalog
│   ├── routes/              items, orders, auth, otp, admin
│   ├── services/            sms, email, whatsapp, notify, payments
│   ├── middleware/          JWT admin auth
│   └── .env.example         All configurable keys (copy to .env)
├── frontend/                React + Vite + Tailwind CSS
│   └── src/
│       ├── pages/           Home, Services, Cart, Checkout, Track, Invoice, admin/*
│       ├── components/      Navbar, Footer, MapPicker, StatusBadge, …
│       ├── context/         CartContext
│       └── api.js           API client + NPR currency helper
├── database/                db.sqlite lives here (created on first run)
├── package.json             Root helper scripts (run both servers)
└── README.md
```

The database is a single SQLite file (`database/db.sqlite`) via Node's built-in `node:sqlite` module —
**zero setup, no separate database server, and no extra dependency to install.** Collections: `items`,
`orders`, `customers`, `adminUsers`, `members`, `inquiries`, `otps`, `passwordResets`, `counters`.
(Earlier versions used a plain JSON file; `migrate-to-sqlite.js` performs a one-time, backed-up import
of an existing `db.json` if you're upgrading from that version.)

---

## 🚀 Running Locally

**Prerequisites:** Node.js 18+ (tested on Node 26) and npm.

### 1. Install dependencies & seed the database
From the project root (`goodwill/`):

```bash
# installs backend + frontend and seeds the DB
cd backend  && npm install && npm run seed && cd ..
cd frontend && npm install && cd ..
```

### 2. Start the backend (terminal 1)
```bash
cd backend
npm start          # -> http://localhost:4000
```

### 3. Start the frontend (terminal 2)
```bash
cd frontend
npm run dev        # -> http://localhost:5173
```

Open **http://localhost:5173**. The Vite dev server proxies `/api` to the backend automatically.

> **Optional one-command run:** from the root, `npm install` then `npm run dev` starts both
> together (uses `concurrently`).

### Admin login
Go to **http://localhost:5173/admin/login**
Default credentials: **`admin` / `admin123`** (change these in `backend/.env`).

### Try the full flow (no keys needed)
1. Go to **Services & Booking**, add items to cart, checkout.
2. Fill details, set pickup/delivery on the map, choose COD.
3. On the OTP step click **Send OTP** — in mock mode the code is shown on screen
   (and printed in the backend console). Enter it, verify, and place the order.
4. You'll get an Order ID + printable invoice, and can track it on **Track Order**.
5. See the order appear in the **admin panel**, update its status, and watch it change on the
   customer's tracking page.

---

## 🔑 Where to Plug in Real API Keys

Copy `backend/.env.example` → `backend/.env` and fill in values as you obtain them.
**Everything works without keys** (mock mode); add keys only when you go live.

### 📱 SMS / OTP — Sparrow SMS (recommended for Nepal) or Twilio
Set `OTP_PROVIDER` to `sparrow`, `twilio`, or `mock`.

- **Sparrow SMS** — https://sparrowsms.com
  1. Create a business account and buy an SMS credit package.
  2. Request an approved **Sender ID / Identity** (required by NTA in Nepal).
  3. Get your **API token** from the dashboard.
  4. Set `SPARROW_TOKEN` and `SPARROW_FROM` (your approved identity) in `.env`.
- **Twilio (fallback)** — https://www.twilio.com/console
  Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and a purchased number as `TWILIO_SMS_FROM`.

### 💬 WhatsApp order notifications — Twilio or Meta
Set `WHATSAPP_PROVIDER` to `twilio`, `meta`, or `mock`.
Numbers to notify are in `WHATSAPP_NOTIFY_NUMBERS` (defaults to the two shop numbers).

- **Twilio WhatsApp** — https://www.twilio.com/whatsapp
  1. Enable the WhatsApp **Sandbox** (for testing) or apply for a WhatsApp Business sender.
  2. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_WHATSAPP_FROM`
     (e.g. `whatsapp:+14155238886`).
  3. Each recipient must first join your sandbox / opt in.
- **Meta WhatsApp Cloud API** — https://developers.facebook.com
  1. Create a Meta app → add the **WhatsApp** product.
  2. Get a **Phone Number ID** and a **permanent access token** (System User token).
  3. Set `META_WHATSAPP_PHONE_ID` and `META_WHATSAPP_TOKEN`.
  4. For business-initiated messages you must use an **approved message template**.

### ✉️ Email notifications — SMTP (e.g. Gmail)
Set `EMAIL_PROVIDER=smtp`. Orders are emailed to `ORDER_NOTIFY_EMAIL`
(default `shrestha712sujan@gmail.com`).
- **Gmail:** enable 2-Factor Auth, then create an **App Password**
  (Google Account → Security → App passwords) and set:
  `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=<your gmail>`, `SMTP_PASS=<app password>`.

### 💳 Payments — QR + screenshot (no gateway integration)
There is **no payment-gateway API integration**. Online payment works by QR + proof:
1. At checkout the customer picks **eSewa** or **Khalti**, verifies their phone (OTP),
   then sees your shop's **QR** and the exact amount to pay.
2. They pay in their own app and **upload a screenshot** of the successful payment.
   The button to place the order stays disabled until the screenshot is uploaded.
3. The order is created with payment status **`pending`**. In the **admin panel**,
   open the order to see the screenshot and click **Mark as paid** once verified.
4. **Cash on Delivery** skips all of this — no QR, no screenshot.

**Set your QR images:** replace the placeholders at
`frontend/public/qr/esewa.svg` and `frontend/public/qr/khalti.svg` with your real
shop QR codes (PNG works too — update the paths in `Checkout.jsx` if you change the extension).
Screenshots are stored server-side under `backend/uploads/` with random filenames.

### 🗺️ Maps
Uses **Leaflet + OpenStreetMap + Nominatim** — **free, no API key required**.
Address autocomplete uses the public Nominatim service (fine for development; for heavy
production traffic, self-host Nominatim or switch to a paid geocoder).

---

## 🔐 Security notes for production
- Change `ADMIN_USERNAME` / `ADMIN_PASSWORD` and set a strong random `JWT_SECRET`.
  With `NODE_ENV=production`, the server **refuses to start** if `JWT_SECRET` is
  missing, too short, or left at a known default.
- SQLite comfortably handles hundreds of thousands of orders (benchmarked: a single write stays
  ~4ms at 200,000 orders, vs. the old JSON-file design's ~3.3s full-file rewrite per write). For
  very high traffic or multi-server deployments, the same `db.js` collection API would still map
  cleanly onto Postgres if that's ever needed.
- Payments are shop-verified (see the Payments section) — no unauthenticated
  "mark paid" endpoint exists.
- OTP endpoints are rate-limited (per phone + per IP) and the OTP code is generated
  with a cryptographic RNG. Still put the app behind **HTTPS** in production.
- Public order tracking is by the **random Order ID only** (bill numbers are
  sequential and are never accepted for public lookup, to prevent enumeration of
  customer details).
- Payment screenshots under `backend/uploads/` are validated (type + size) and
  stored with random, non-guessable names.

---

## 🧾 Key API Endpoints (reference)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/items` | Public catalog |
| POST | `/api/otp/send` · `/verify` | Phone OTP |
| POST | `/api/orders` | Create order (requires verified OTP) |
| GET | `/api/orders/track/:id` | Track by Order ID / Bill No |
| POST | `/api/auth/login` | Admin login → JWT |
| GET | `/api/admin/stats` | Dashboard metrics |
| GET | `/api/admin/orders` | Orders list (filters: `status`, `q`, `from`, `to`) |
| PATCH | `/api/admin/orders/:id/status` | Update status |
| GET | `/api/admin/orders/map` | Active pickup/delivery coords |
| GET/POST/PUT/DELETE | `/api/items…` | Catalog CRUD (admin) |
| GET | `/api/admin/customers…` | Customer history + reliability |
| PATCH | `/api/admin/customers/:phone/block` | Block/unblock |

---

Built with React, Tailwind CSS, Express, and Leaflet. All amounts in NPR. 🇳🇵
