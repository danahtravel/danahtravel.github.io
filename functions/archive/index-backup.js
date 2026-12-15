const functions = require('firebase-functions/v1'); // <-- Forced v1 Engine
const admin = require('firebase-admin');
const express = require('express');
const cors = require('cors');
const { onRequest } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require("firebase-functions/v2");
const axios = require('axios');
const nodemailer = require('nodemailer');

// Initialize Firebase Admin
admin.initializeApp();

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: 'your-email@gmail.com', pass: 'your-app-password' }
});

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

// Amadeus GDS token cache
let amadeusToken = null;
let amadeusTokenExpiry = 0;

const AMADEUS_CLIENT_ID = process.env.AMADEUS_CLIENT_ID || 'YOUR_CLIENT_ID';
const AMADEUS_CLIENT_SECRET = process.env.AMADEUS_CLIENT_SECRET || 'YOUR_CLIENT_SECRET';
const AMADEUS_BASE_URL = 'https://test.api.amadeus.com'; // Change to 'https://api.amadeus.com' for production

async function getAmadeusToken() {
  if (amadeusToken && Date.now() < amadeusTokenExpiry - 60000) {
    return amadeusToken;
  }
  try {
    const response = await axios.post(
      `${AMADEUS_BASE_URL}/v1/security/oauth2/token`,
      new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: AMADEUS_CLIENT_ID,
        client_secret: AMADEUS_CLIENT_SECRET
      }),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    amadeusToken = response.data.access_token;
    amadeusTokenExpiry = Date.now() + response.data.expires_in * 1000;
    return amadeusToken;
  } catch (error) {
    console.error('Amadeus auth error:', error.response?.data || error.message);
    throw new Error('Unable to authenticate with Amadeus GDS');
  }
}

// Import routes
const bookingRoutes = require('./routes/booking');
const notifyRoutes = require('./routes/notify');
const productRoutes = require('./routes/products');
const paymentRoutes = require('./routes/payments'); // Standardized to plural

// ----------------------------------------------------------------------
// SECURITY GATEKEEPERS
// ----------------------------------------------------------------------
const { authenticate, requireAdmin, requireHR } = require('./middleware/rbac');

// ----------------------------------------------------------------------
// PUBLIC ROUTES
// ----------------------------------------------------------------------
app.get('/api/status', (req, res) => {
  res.status(200).json({ status: 'operational', timestamp: new Date().toISOString() });
});

// Amadeus GDS Flight Search
app.post('/api/amadeus/search', async (req, res) => {
  try {
    const { from, to, depart, return: returnDate, pax, cabin } = req.body;
    if (!from || !to || !depart) {
      return res.status(400).json({ success: false, error: 'Missing required fields (from, to, depart).' });
    }

    const token = await getAmadeusToken();
    const params = {
      originLocationCode: from.toUpperCase(),
      destinationLocationCode: to.toUpperCase(),
      departureDate: depart,
      adults: parseInt(pax) || 1,
      max: 10
    };
    if (returnDate) params.returnDate = returnDate;
    if (cabin) params.travelClass = cabin.toUpperCase();

    const response = await axios.get(`${AMADEUS_BASE_URL}/v2/shopping/flight-offers`, {
      headers: { Authorization: `Bearer ${token}` },
      params
    });

    const flights = response.data.data.map(offer => ({
      id: offer.id,
      price: offer.price.grandTotal,
      currency: offer.price.currency,
      airline: offer.itineraries[0]?.segments[0]?.carrierCode || 'N/A',
      departure: offer.itineraries[0]?.segments[0]?.departure?.at,
      arrival: offer.itineraries[0]?.segments[0]?.arrival?.at,
      duration: offer.itineraries[0]?.duration
    }));

    return res.json({ success: true, flights });
  } catch (error) {
    console.error('Amadeus search error:', error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      error: 'Flight search failed. Please try again later.'
    });
  }
});

// Journeys / products catalog: public read + admin write (validated & audited).
app.use('/api/products', productRoutes);

// Additional system routes mounted
app.use('/api/booking', bookingRoutes);
app.use('/api/notify', notifyRoutes);

// Payment Gateway Integration (N-Genius)
// Note: payments.js handles its own JWT verification internally for checkout flows.
app.use('/api/payments', paymentRoutes); //app.use('/api/payments', paymentsRouter);

// ----------------------------------------------------------------------
// N-GENIUS WEBHOOK LISTENER
// ----------------------------------------------------------------------
app.post('/api/webhooks/ngenius', async (req, res) => {
    try {
        const payload = req.body;
        const orderReference = payload.merchantOrderReference;
        const state = payload.state;
        const db = admin.firestore(); // Call db directly from your existing admin instance

        if (!orderReference) return res.status(400).send('Missing merchantOrderReference');
        if (state !== 'CAPTURED') return res.status(200).send('Event acknowledged');

        console.log(`[Webhook] Processing CAPTURED payment for: ${orderReference}`);

        const paymentsRef = db.collection('payments');
        const snapshot = await paymentsRef.where('merchantOrderReference', '==', orderReference).limit(1).get();

        if (snapshot.empty) return res.status(404).send('Payment not found');

        const paymentDoc = snapshot.docs[0];
        const paymentData = paymentDoc.data();

        if (paymentData.status === 'CAPTURED') return res.status(200).send('Already processed');

        // Execute Transaction
        await db.runTransaction(async (transaction) => {
            const userRef = db.collection('users').doc(paymentData.uid);
            const userDoc = await transaction.get(userRef);
            
            if (!userDoc.exists) throw new Error('User not found');
            const userData = userDoc.data();

            // A. Update Payment
            transaction.update(paymentDoc.ref, { 
                status: 'CAPTURED',
                capturedAt: admin.firestore.FieldValue.serverTimestamp()
            });

            // B. Create Itinerary
            const itineraryRef = db.collection('Itineraries').doc();
            transaction.set(itineraryRef, {
                uid: paymentData.uid,
                paymentId: paymentDoc.id,
                cartId: paymentData.cartId,
                status: 'CONFIRMED',
                amount: paymentData.amount,
                currency: paymentData.currency,
                bookingReference: `DANAH-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
                createdAt: admin.firestore.FieldValue.serverTimestamp()
            });

            // C. Calculate and Award Points
            const pointsEarned = Math.floor(paymentData.amount / 10);
            transaction.update(userRef, {
                danahpoints: (parseInt(userData.danahpoints || "0", 10) + pointsEarned).toString()
            });

            // D. Log the Reward Transaction
            const rewardLogRef = db.collection('rewards_transactions').doc();
            transaction.set(rewardLogRef, {
                uid: paymentData.uid,
                type: 'EARN',
                points: pointsEarned,
                source: paymentData.cartId,
                timestamp: admin.firestore.FieldValue.serverTimestamp()
            });
        });

        console.log(`[Webhook] Success for ${orderReference}`);
        return res.status(200).send('Success');

    } catch (error) {
        console.error('[Webhook Error]:', error);
        return res.status(500).send('Server Error');
    }
});
// ----------------------------------------------------------------------
// AUTHENTICATED ROUTES
// ----------------------------------------------------------------------
app.get('/api/user/profile', authenticate, (req, res) => {
  res.status(200).json({ success: true, uid: req.user.uid });
});

app.get('/api/hr/employees', authenticate, requireHR, (req, res) => {
  res.status(200).json({ success: true, data: [] });
});

app.post('/api/admin/export', authenticate, requireAdmin, (req, res) => {
  res.status(200).json({ success: true, message: 'Export queued.' });
});

// ----------------------------------------------------------------------
// SECURE ROLE MANAGEMENT 
// ----------------------------------------------------------------------
app.post('/api/admin/set-role', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { targetUid, role } = req.body;
    if (!targetUid || !['admin', 'hr', 'customer'].includes(role)) {
      return res.status(400).json({ success: false, error: 'targetUid and role (admin|hr|customer) are required.' });
    }
    const claims = role === 'admin' ? { admin: true } : role === 'hr' ? { hr: true } : {};
    await admin.auth().setCustomUserClaims(targetUid, claims);

    await admin.firestore().collection('system_logs').add({
      actorUid: req.user.uid,
      action: 'ROLE_GRANT',
      targetResource: `users/${targetUid}`,
      newState: { role },
      ipAddress: req.headers['x-forwarded-for'] || req.ip || null,
      timestamp: admin.firestore.FieldValue.serverTimestamp()
    });

    res.status(200).json({ success: true, message: `Role '${role}' set. Target must sign out and back in to refresh their token.` });
  } catch (error) {
    next(error);
  }
});

// ----------------------------------------------------------------------
// CENTRAL ERROR BOUNDARY
// ----------------------------------------------------------------------
app.use((err, req, res, next) => {
  console.error(`[Fatal Node.js Error] Stack: ${err.stack}`);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal Server Infrastructure Failure'
  });
});

// ----------------------------------------------------------------------
// SET SECRETS AND DEPLOY
// ----------------------------------------------------------------------
setGlobalOptions({ 
    secrets: ["NGENIUS_API_KEY", "NGENIUS_OUTLET_ID"],
    region: "us-central1"
});

// Export the API using v2 syntax ONLY
exports.api = onRequest(app);

exports.sendReservationConfirmation = functions.firestore
  .document('reservation_requests/{docId}')
  .onCreate(async (snap, context) => {
    const data = snap.data();
    const mailOptions = {
      from: 'Danah Travel <noreply@danahtravel.sa>',
      to: data.email,
      subject: 'Reservation Request Received',
      html: `<h3>Thank you, ${data.fullName}!</h3><p>Your reservation request for <strong>${data.destination}</strong> has been received. We will contact you within 2 hours.</p>`
    };
    await transporter.sendMail(mailOptions);
    console.log('Confirmation email sent to', data.email);
  });

//exports.api = onRequest({ region: 'us-central1', secrets: ['NGENIUS_API_KEY', 'NGENIUS_OUTLET_ID'] }, app);