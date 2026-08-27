// Seeds the JSON database with a default admin user and a starter catalog.
// Run with:  npm run seed
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import db from './db.js';

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const DELIVERY_USERNAME = process.env.DELIVERY_USERNAME || 'delivery';
const DELIVERY_PASSWORD = process.env.DELIVERY_PASSWORD || 'delivery123';

// These fallback passwords are fine for local dev, but they're now public
// (this is source code) — refuse to create a live admin/delivery account
// with a guessable default password in production, the same way server.js
// already refuses to boot with a weak JWT_SECRET there.
if (process.env.NODE_ENV === 'production' && (!process.env.ADMIN_PASSWORD || !process.env.DELIVERY_PASSWORD)) {
  console.error('FATAL: set ADMIN_PASSWORD and DELIVERY_PASSWORD (strong, unique values) before seeding in production.');
  process.exit(1);
}

// Images use Unsplash source URLs (loaded by the browser). Swap for your own later.
const CATALOG = [
  { name: 'Shirt',            category: 'Everyday Wear', priceNPR: 120,  unit: 'piece', image: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=500&q=70' },
  { name: 'Pant / Trouser',   category: 'Everyday Wear', priceNPR: 140,  unit: 'piece', image: 'https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=500&q=70' },
  { name: 'T-Shirt',          category: 'Everyday Wear', priceNPR: 90,   unit: 'piece', image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=500&q=70' },
  { name: 'Coat / Blazer',    category: 'Formal Wear',   priceNPR: 350,  unit: 'piece', image: 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?w=500&q=70' },
  { name: '2-Piece Suit',     category: 'Formal Wear',   priceNPR: 600,  unit: 'set',   image: 'https://images.unsplash.com/photo-1507679799987-c73779587ccf?w=500&q=70' },
  { name: 'Tie',              category: 'Formal Wear',   priceNPR: 80,   unit: 'piece', image: 'https://images.unsplash.com/photo-1589756823695-278bc923f962?w=500&q=70' },
  { name: 'Saree',            category: 'Ethnic Wear',   priceNPR: 400,  unit: 'piece', image: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=500&q=70' },
  { name: 'Lehenga',          category: 'Ethnic Wear',   priceNPR: 900,  unit: 'set',   image: 'https://images.unsplash.com/photo-1583391733956-6c78276477e2?w=500&q=70' },
  { name: 'Kurta / Daura',    category: 'Ethnic Wear',   priceNPR: 250,  unit: 'piece', image: 'https://images.unsplash.com/photo-1622470953794-aa9c70b0fb9d?w=500&q=70' },
  { name: 'Blanket',          category: 'Household',     priceNPR: 500,  unit: 'piece', image: 'https://images.unsplash.com/photo-1580301762395-83204f8b3c86?w=500&q=70' },
  { name: 'Curtain',          category: 'Household',     priceNPR: 300,  unit: 'panel', image: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=500&q=70' },
  { name: 'Bed Sheet Set',    category: 'Household',     priceNPR: 280,  unit: 'set',   image: 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=500&q=70' },
  // Iron / Steam Press only — cheaper than a full dry clean, no washing.
  { name: 'Shirt (Iron only)',         category: 'Iron / Steam Press', priceNPR: 40, unit: 'piece', image: 'https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=500&q=70' },
  { name: 'T-Shirt (Iron only)',       category: 'Iron / Steam Press', priceNPR: 35, unit: 'piece', image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=500&q=70' },
  { name: 'Pant / Trouser (Iron only)',category: 'Iron / Steam Press', priceNPR: 45, unit: 'piece', image: 'https://images.unsplash.com/photo-1473966968600-fa801b869a1a?w=500&q=70' },
  { name: 'Kurta / Daura (Iron only)', category: 'Iron / Steam Press', priceNPR: 50, unit: 'piece', image: 'https://images.unsplash.com/photo-1622470953794-aa9c70b0fb9d?w=500&q=70' },
  { name: 'Saree (Iron only)',         category: 'Iron / Steam Press', priceNPR: 80, unit: 'piece', image: 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=500&q=70' },
];

function seed() {
  // Admin
  if (!db.find('adminUsers', (u) => u.username === ADMIN_USERNAME)) {
    db.insert('adminUsers', {
      id: nanoid(10),
      username: ADMIN_USERNAME,
      passwordHash: bcrypt.hashSync(ADMIN_PASSWORD, 10),
      role: 'owner',
      createdAt: new Date().toISOString(),
    });
    console.log(`✔ Admin user created: ${ADMIN_USERNAME} / ${ADMIN_PASSWORD}`);
  } else {
    console.log('• Admin user already exists, skipping.');
  }

  // Delivery staff (own portal at /delivery)
  if (!db.find('adminUsers', (u) => u.username === DELIVERY_USERNAME)) {
    db.insert('adminUsers', {
      id: nanoid(10),
      username: DELIVERY_USERNAME,
      passwordHash: bcrypt.hashSync(DELIVERY_PASSWORD, 10),
      role: 'delivery',
      createdAt: new Date().toISOString(),
    });
    console.log(`✔ Delivery user created: ${DELIVERY_USERNAME} / ${DELIVERY_PASSWORD}`);
  } else {
    console.log('• Delivery user already exists, skipping.');
  }

  // Catalog
  if (db.all('items').length === 0) {
    // Quick Service (24hr turnaround) is only realistic for fast, simple
    // items — everyday wear and iron-only items, not bulky/delicate pieces.
    const QUICK_SERVICE_CATEGORIES = ['Everyday Wear', 'Iron / Steam Press'];
    CATALOG.forEach((c) =>
      db.insert('items', {
        id: nanoid(10),
        ...c,
        active: true,
        quickService: QUICK_SERVICE_CATEGORIES.includes(c.category),
        createdAt: new Date().toISOString(),
      })
    );
    console.log(`✔ Seeded ${CATALOG.length} catalog items.`);
  } else {
    console.log('• Catalog already has items, skipping.');
  }

  console.log('Done. You can now run: npm start');
}

seed();
