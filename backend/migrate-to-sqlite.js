// One-time migration: database/db.json (JSON-file store) -> database/db.sqlite
// (via db.js, now SQLite-backed). Safe to re-run: it always starts from a
// fresh db.sqlite so re-running just re-imports the current db.json.
//
// Run with:  node migrate-to-sqlite.js
import { existsSync, copyFileSync, readFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'database');
const JSON_FILE = join(DATA_DIR, 'db.json');
const SQLITE_FILE = join(DATA_DIR, 'db.sqlite');

if (!existsSync(JSON_FILE)) {
  console.log('No database/db.json found — nothing to migrate (a fresh db.sqlite will be created on first run).');
  process.exit(0);
}

// Safety: back up the JSON file before touching anything, and start from a
// clean SQLite file so this script is idempotent.
const backupPath = join(DATA_DIR, 'db.json.backup-before-sqlite');
copyFileSync(JSON_FILE, backupPath);
console.log(`Backed up db.json -> ${backupPath}`);

for (const f of [SQLITE_FILE, SQLITE_FILE + '-wal', SQLITE_FILE + '-shm']) {
  if (existsSync(f)) unlinkSync(f);
}

const raw = JSON.parse(readFileSync(JSON_FILE, 'utf-8'));
const { default: db } = await import('./db.js'); // creates db.sqlite + schema on import

let counts = {};

for (const item of raw.items || []) db.insert('items', item);
counts.items = (raw.items || []).length;

for (const c of raw.customers || []) db.insert('customers', c);
counts.customers = (raw.customers || []).length;

for (const u of raw.adminUsers || []) db.insert('adminUsers', u);
counts.adminUsers = (raw.adminUsers || []).length;

for (const m of raw.members || []) db.insert('members', m);
counts.members = (raw.members || []).length;

for (const i of raw.inquiries || []) db.insert('inquiries', i);
counts.inquiries = (raw.inquiries || []).length;

for (const o of raw.otps || []) db.insert('otps', o);
counts.otps = (raw.otps || []).length;

for (const r of raw.passwordResets || []) db.insert('passwordResets', r);
counts.passwordResets = (raw.passwordResets || []).length;

for (const o of raw.orders || []) db.orders.insert(o);
counts.orders = (raw.orders || []).length;

// Preserve the exact counters (order/billNo sequence, membership ID sequence)
// so new IDs continue right where they left off — no gaps, no collisions.
if (raw.counters) {
  for (const [name, value] of Object.entries(raw.counters)) {
    if (typeof value === 'number') db.setCounter(name, value);
  }
}
counts.counters = raw.counters ? Object.keys(raw.counters).length : 0;

console.log('\nMigration complete. Rows imported:');
for (const [table, n] of Object.entries(counts)) console.log(`  ${table.padEnd(15)} ${n}`);
console.log(`\nSQLite database: ${SQLITE_FILE}`);
console.log('The app now reads from db.sqlite. The original db.json is untouched (and backed up) as a fallback.');
