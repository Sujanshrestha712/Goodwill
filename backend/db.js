// ============================================================
// SQLite-backed "database" (via Node's built-in node:sqlite — zero extra
// dependency, ships with Node itself). Replaces the earlier JSON-file store,
// which rewrote the ENTIRE file on every single mutation; at real scale
// (measured: 200,000 orders) that meant a ~3.3s freeze of the whole server
// on every write. SQLite updates one row at a time instead.
//
// Design: every table keeps its full record as a JSON blob in a `doc`
// column (so reads/writes are a straight round-trip, zero risk of a
// hand-written column mapping silently dropping a field) PLUS a handful of
// real, indexed columns duplicating just the fields that are actually
// filtered/sorted/aggregated on. Small tables (items, customers, adminUsers,
// members, inquiries, otps, passwordResets) never need more than that.
// `orders` is the one table that can realistically reach hundreds of
// thousands of rows, so it gets a dedicated, indexed query API below
// instead of the generic find/filter/all methods — see `db.orders.*`.
//
// SCHEMA (collections, all reachable via the generic API except orders):
//   items      : service items in the catalog        { id, name, category, priceNPR, image, unit, active }
//   customers  : one record per phone number          { phone, name, email, reliabilityScore, blocked, noShowCount, totalOrders, createdAt }
//   orders     : customer orders                       { id, billNo, customer{}, items[], totals{}, addresses{}, pickup{}, deliveryDate, payment{}, status, statusHistory[], verified, membershipId, pointsEarned, discountCode, createdAt }
//   adminUsers : admin panel + delivery staff logins   { id, username, passwordHash, role, createdAt }
//   members    : loyalty membership accounts           { id, membershipId, name, email, phone, location, passwordHash, points, profileImage, redemptions[], createdAt }
//   inquiries  : Contact page messages                 { id, name, phone, message, read, createdAt }
//   otps       : transient OTP codes keyed by phone    { phone, code, expiresAt, attempts, verified }
//   passwordResets : membership forgot-password codes  { membershipId, channel, code, expiresAt, attempts, verified }
//   paymentQr  : admin-managed eSewa/Khalti QR images   { method, url, updatedAt }
//   counters   : running numbers for bill/order/member ids  { order, membership }
// ============================================================
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'database');
const DB_FILE = join(DATA_DIR, 'db.sqlite');

if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
const conn = new DatabaseSync(DB_FILE);
conn.exec('PRAGMA journal_mode = WAL');
conn.exec('PRAGMA foreign_keys = ON');

// ---- schema ----
conn.exec(`
  CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS customers (phone TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS adminUsers (id TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY, membershipId TEXT UNIQUE, email TEXT UNIQUE, phone TEXT UNIQUE, doc TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS inquiries (id TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS otps (phone TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS passwordResets (membershipId TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS paymentQr (method TEXT PRIMARY KEY, doc TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    billNo TEXT,
    customerName TEXT,
    customerPhone TEXT,
    status TEXT,
    paymentMethod TEXT,
    paymentStatus TEXT,
    membershipId TEXT,
    grandTotal INTEGER,
    createdAt TEXT,
    doc TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  CREATE INDEX IF NOT EXISTS idx_orders_customerPhone ON orders(customerPhone);
  CREATE INDEX IF NOT EXISTS idx_orders_membershipId ON orders(membershipId);
  CREATE INDEX IF NOT EXISTS idx_orders_createdAt ON orders(createdAt);
`);

// Natural key column per generic table (what callers pass as the doc's own
// identifying field — mirrors how the old JSON-file collections were keyed).
const PK = {
  items: 'id',
  customers: 'phone',
  adminUsers: 'id',
  members: 'id',
  inquiries: 'id',
  otps: 'phone',
  passwordResets: 'membershipId',
  paymentQr: 'method',
};

const stmtCache = new Map();
function stmt(sql) {
  let s = stmtCache.get(sql);
  if (!s) { s = conn.prepare(sql); stmtCache.set(sql, s); }
  return s;
}

function parseDoc(row) {
  return row ? JSON.parse(row.doc) : undefined;
}

// ---- generic small-table engine ----
// Pulls the whole table (rows are small; even 1,000+ members is trivial —
// see the class comment) and runs the JS predicate, exactly like the old
// in-memory array API. Writes touch only the affected row(s).
//
// `table` reaching any of these as anything other than a hardcoded literal
// would be a SQL injection point (it's interpolated directly, since a table
// name can't be a bound `?` parameter) — every call site today only ever
// passes a fixed literal, but that's a convention, not something enforced
// here. This guard makes a future mistake fail safe instead of becoming a
// live injection vector.
function assertKnownTable(table) {
  if (!(table in PK)) throw new Error(`db: unknown table "${table}"`);
}
function genericAll(table) {
  assertKnownTable(table);
  return stmt(`SELECT doc FROM ${table}`).all().map(parseDoc);
}
function genericFind(table, predicate) {
  return genericAll(table).find(predicate);
}
function genericFilter(table, predicate) {
  return genericAll(table).filter(predicate);
}
// No predicate -> a real SQL COUNT (cheap, no full-table JSON parse). With a
// predicate, the condition can only live inside the JSON `doc` blob for most
// of these tables, so it still has to be evaluated in JS — same cost as
// before, just named for what it's actually doing.
function genericCount(table, predicate) {
  assertKnownTable(table);
  if (!predicate) return stmt(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return genericFilter(table, predicate).length;
}
function genericInsert(table, doc) {
  assertKnownTable(table);
  const pk = PK[table];
  if (table === 'members') {
    stmt(`INSERT INTO members (id, membershipId, email, phone, doc) VALUES (?, ?, ?, ?, ?)`)
      .run(doc.id, doc.membershipId, doc.email, doc.phone, JSON.stringify(doc));
  } else {
    stmt(`INSERT INTO ${table} (${pk}, doc) VALUES (?, ?)`).run(doc[pk], JSON.stringify(doc));
  }
  return doc;
}
function genericUpdate(table, predicate, patch) {
  assertKnownTable(table);
  const pk = PK[table];
  const current = genericFind(table, predicate);
  if (!current) return null;
  const merged = Object.assign(current, patch); // shallow merge, matches old db.js semantics
  if (table === 'members') {
    stmt(`UPDATE members SET doc = ?, membershipId = ?, email = ?, phone = ? WHERE id = ?`)
      .run(JSON.stringify(merged), merged.membershipId, merged.email, merged.phone, merged.id);
  } else {
    stmt(`UPDATE ${table} SET doc = ? WHERE ${pk} = ?`).run(JSON.stringify(merged), merged[pk]);
  }
  return merged;
}
function genericRemove(table, predicate) {
  assertKnownTable(table);
  const pk = PK[table];
  const matches = genericFilter(table, predicate);
  for (const doc of matches) stmt(`DELETE FROM ${table} WHERE ${pk} = ?`).run(doc[pk]);
  return matches.length;
}

// ---- orders: dedicated, indexed API (the one table that can get huge) ----
function orderToRow(order) {
  return {
    id: order.id,
    billNo: order.billNo,
    customerName: order.customer?.name ?? '',
    customerPhone: order.customer?.phone ?? '',
    status: order.status,
    paymentMethod: order.payment?.method ?? '',
    paymentStatus: order.payment?.status ?? '',
    membershipId: order.membershipId ?? null,
    grandTotal: order.totals?.grandTotal ?? 0,
    createdAt: order.createdAt,
    doc: JSON.stringify(order),
  };
}

const orders = {
  insert(order) {
    const r = orderToRow(order);
    stmt(`INSERT INTO orders (id, billNo, customerName, customerPhone, status, paymentMethod, paymentStatus, membershipId, grandTotal, createdAt, doc)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(r.id, r.billNo, r.customerName, r.customerPhone, r.status, r.paymentMethod, r.paymentStatus, r.membershipId, r.grandTotal, r.createdAt, r.doc);
    return order;
  },
  getById(id) {
    return parseDoc(stmt(`SELECT doc FROM orders WHERE id = ?`).get(id));
  },
  getByPhone(phone) {
    return stmt(`SELECT doc FROM orders WHERE customerPhone = ? ORDER BY createdAt DESC`).all(phone).map(parseDoc);
  },
  countByPhone(phone) {
    return stmt(`SELECT COUNT(*) AS n FROM orders WHERE customerPhone = ?`).get(phone).n;
  },
  // One grouped query for every phone's order count, instead of one query
  // per customer (see admin.js's customer list, which used to call
  // countByPhone in a loop).
  countsByPhone() {
    const rows = stmt(`SELECT customerPhone, COUNT(*) AS n FROM orders GROUP BY customerPhone`).all();
    return new Map(rows.map((r) => [r.customerPhone, r.n]));
  },
  update(id, patch) {
    const current = orders.getById(id);
    if (!current) return null;
    const merged = Object.assign(current, patch); // shallow merge, matches old db.js semantics
    const r = orderToRow(merged);
    stmt(`UPDATE orders SET billNo=?, customerName=?, customerPhone=?, status=?, paymentMethod=?, paymentStatus=?, membershipId=?, grandTotal=?, createdAt=?, doc=? WHERE id=?`)
      .run(r.billNo, r.customerName, r.customerPhone, r.status, r.paymentMethod, r.paymentStatus, r.membershipId, r.grandTotal, r.createdAt, r.doc, id);
    return merged;
  },
  // Paginated on purpose — with no cap this pulled the entire table into
  // memory on every call, which is exactly the "200,000 orders" scale this
  // whole SQLite migration (see the file header) was meant to survive. `q`
  // runs as real SQL LIKE clauses against the indexed/real columns (not a
  // JS filter over the full result set) specifically so LIMIT/OFFSET still
  // page correctly even when a search term is present.
  list({ status, q, from, to, limit, offset } = {}) {
    const clauses = [];
    const params = [];
    if (status) { clauses.push('status = ?'); params.push(status); }
    if (from) { clauses.push('createdAt >= ?'); params.push(from); }
    if (to) { clauses.push('createdAt <= ?'); params.push(to + 'T23:59:59'); }
    if (q) {
      const like = `%${String(q)}%`;
      clauses.push('(id LIKE ? OR billNo LIKE ? OR customerName LIKE ? OR customerPhone LIKE ?)');
      params.push(like, like, like, like);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const cappedLimit = Math.min(Math.max(Math.floor(Number(limit)) || 50, 1), 200);
    const cappedOffset = Math.max(Math.floor(Number(offset)) || 0, 0);
    const rows = stmt(`SELECT doc FROM orders ${where} ORDER BY createdAt DESC LIMIT ? OFFSET ?`)
      .all(...params, cappedLimit, cappedOffset).map(parseDoc);
    const total = stmt(`SELECT COUNT(*) AS n FROM orders ${where}`).get(...params).n;
    return { rows, total, limit: cappedLimit, offset: cappedOffset };
  },
  activeForMap() {
    return stmt(`SELECT doc FROM orders WHERE status NOT IN ('Delivered', 'Cancelled')`).all().map(parseDoc);
  },
  // Delivery queue: active orders always included; Delivered/Cancelled
  // (both terminal — nothing left to act on) only if they reached that state
  // recently, so the portal doesn't accumulate months of old history. Exact
  // "recently reached this state" needs the last statusHistory entry (JSON
  // payload), so we SQL-prefilter generously by createdAt (indexed, fast even
  // at huge scale) then apply the precise check in JS over that small
  // candidate set.
  deliveryQueue(cutoffISO, terminalAt) {
    const wideBound = new Date(new Date(cutoffISO).getTime() - 60 * 86400000).toISOString();
    const candidates = stmt(`SELECT doc FROM orders WHERE status NOT IN ('Delivered', 'Cancelled') OR createdAt >= ? ORDER BY createdAt ASC`)
      .all(wideBound).map(parseDoc);
    return candidates.filter((o) => (o.status !== 'Delivered' && o.status !== 'Cancelled') || terminalAt(o) >= cutoffISO);
  },
  stats(statusList) {
    const agg = stmt(`
      SELECT
        COUNT(*) AS totalOrders,
        SUM(CASE WHEN status NOT IN ('Delivered','Cancelled') THEN 1 ELSE 0 END) AS pendingOrders,
        SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END) AS deliveredOrders,
        SUM(CASE WHEN status != 'Cancelled' THEN grandTotal ELSE 0 END) AS revenueNPR,
        SUM(CASE WHEN paymentStatus = 'paid' THEN grandTotal ELSE 0 END) AS paidRevenueNPR,
        SUM(CASE WHEN paymentMethod = 'cod' AND paymentStatus != 'paid' THEN 1 ELSE 0 END) AS codPending
      FROM orders
    `).get();
    const byStatus = {};
    for (const s of statusList) {
      byStatus[s] = stmt(`SELECT COUNT(*) AS n FROM orders WHERE status = ?`).get(s).n;
    }
    return {
      totalOrders: agg.totalOrders || 0,
      pendingOrders: agg.pendingOrders || 0,
      deliveredOrders: agg.deliveredOrders || 0,
      revenueNPR: agg.revenueNPR || 0,
      paidRevenueNPR: agg.paidRevenueNPR || 0,
      codPending: agg.codPending || 0,
      byStatus,
    };
  },
};

export const db = {
  all: genericAll,
  find: genericFind,
  filter: genericFilter,
  count: genericCount,
  insert: genericInsert,
  update: genericUpdate,
  remove: genericRemove,
  nextCounter(name, base = 1000) {
    conn.exec('BEGIN IMMEDIATE');
    try {
      const row = stmt(`SELECT value FROM counters WHERE name = ?`).get(name);
      const next = (row?.value ?? base) + 1;
      if (row) stmt(`UPDATE counters SET value = ? WHERE name = ?`).run(next, name);
      else stmt(`INSERT INTO counters (name, value) VALUES (?, ?)`).run(name, next);
      conn.exec('COMMIT');
      return next;
    } catch (err) {
      conn.exec('ROLLBACK');
      throw err;
    }
  },
  // Sets a counter to an exact value (vs. nextCounter's increment-by-1).
  // Used by the JSON->SQLite migration script to carry over existing values.
  setCounter(name, value) {
    stmt(`INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value`).run(name, value);
  },
  orders,
  // No-op kept only for source compatibility with any lingering call site —
  // every write above already commits immediately, there's nothing to flush.
  save() {},
};

export default db;
