const { onRequest } = require('firebase-functions/v2/https');
const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

// 1. Import the unified App factory
const createApp = require('./app');
const app = createApp();

// 2. HTTP API Endpoint (2nd Gen - Deployed)
// Secrets (e.g. MOYASAR_SECRET_KEY) are injected into the container by
// Firebase Secret Manager and read via process.env inside the route handlers.
exports.api = onRequest(
  {
    region: 'us-central1',
    cors: true
  },
  app
);

// 3. Firestore Trigger (1st Gen - Bypasses Eventarc limitations)
exports.sendReservationConfirmation = functions
  .region('us-central1')
  .firestore
  .document('bookings/{bookingId}')
  .onCreate(async (snap, context) => {
    const booking = snap.data();
    if (!booking) return;

    console.log(`New reservation created for booking: ${context.params.bookingId}`, booking);
});

// 4. Firebase Auth Trigger: Provision Firestore profile and Custom Claims
exports.onUserSignup = functions
  .region('us-central1')
  .auth.user()
  .onCreate(async (user) => {
    try {
      const db = admin.firestore();

      // Sync Custom Auth Claims for backend RBAC
      await admin.auth().setCustomUserClaims(user.uid, { customer: true });

      // Persist profile data (merge: true safeguards against frontend overwrites)
      await db.collection('users').doc(user.uid).set({
        email: user.email,
        displayName: user.displayName || 'New Traveler',
        role: 'customer',
        danahpoints: "0",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        lastLogin: admin.firestore.FieldValue.serverTimestamp()
      }, { merge: true });

      console.log(`[Auth Sync] Provisioned Firestore profile & claims for UID: ${user.uid}`);
    } catch (error) {
      console.error(`[Auth Sync Error] Failed to create profile for UID: ${user.uid}`, error);
    }
  });
