/* ============================================================
   seed_inventory.js  —  LOCAL ONE-OFF (writes to PRODUCTION Firestore)
   ------------------------------------------------------------
   Creates inventory/inv_ruh_dxb_001 — the doc /api/payments/moyasar-charge
   looks up. Shape covers every reader: checkout (pricing.total_SAR),
   the webhook itinerary mint (route/carrier/schedule), and the admin
   Eagle Eye table (inventory.seatsAvailable, pricing.baseFare_SAR).

   RUN:
     GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node seed_inventory.js

   SAFETY: total_SAR is 1.00 on purpose — with Moyasar the test
   is only a SAR 1 hold you can void. Raise it to a real fare later.
   ============================================================ */

const admin = require('firebase-admin');

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('✗ Set GOOGLE_APPLICATION_CREDENTIALS to your service-account key path.');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();

const inventoryDoc = {
  type: 'flight',
  status: 'active',
  slug: 'inv_ruh_dxb_001',
  route: { origin: 'RUH', destination: 'DXB' },
  carrier: {
    airline: 'Saudia',
    flightNumber: 'SV1234',
    logo: '/media/images/logos/danah-icon.png'
  },
  schedule: {
    departure: '2026-08-15T09:00:00+03:00',
    arrival:   '2026-08-15T11:45:00+03:00'
  },
  pricing: {
    baseFare_SAR: '3750.00',   // shown in the admin table
    tax_SAR: '0.15',         // new field for tax
    total_SAR: '1.00'       // <-- The exact multiplier for N-Genius
  },
  inventory: { seatsAvailable: 42, totalSeats: 180 },
  createdAt: admin.firestore.FieldValue.serverTimestamp()
};

(async () => {
  try {
    await db.collection('inventory').doc('inv_ruh_dxb_001').set(inventoryDoc);
    console.log('✓ seeded inventory/inv_ruh_dxb_001 (total_SAR = 1.00, status = active)');
    process.exit(0);
  } catch (e) {
    console.error('✗ Failed:', e.message);
    process.exit(1);
  }
})();