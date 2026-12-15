/* ============================================================
   functions/routes/payments.js  —  Network International n-genius
   ------------------------------------------------------------
   Isolated payment path for a single TEST flight, so we prove the
   money round-trip without touching Amadeus yet.

     POST /api/payments/create-order   -> { paymentUrl, reference }
     GET  /api/payments/status/:ref    -> { state, order }
     POST /api/payments/webhook        -> n-genius calls this on completion

   SECURITY:
   - API key + outlet reference come from env (functions/.env in dev,
     `firebase functions:secrets:set` in prod). NEVER in client code.
   - The amount is decided HERE, server-side. The browser never sends it.
   - Payment is only ever trusted after re-querying the order state
     from n-genius — never from the browser redirect alone.
   ============================================================ */
   /* ============================================================
   DANAH TRAVEL — SECURE PAYMENT GATEWAY (N-Genius)
   ------------------------------------------------------------
   Architecture: Zero-Trust Backend. 
   Prices are ALWAYS fetched securely from the 'products' 
   Firestore collection. The client only provides the ID.
   ============================================================ */

const express = require('express');
const admin = require('firebase-admin');

const router = express.Router();
const db = admin.firestore();
const serverTs = () => admin.firestore.FieldValue.serverTimestamp();

// ---- Config (sandbox by default) --------------------------------------
const ENV        = process.env.NGENIUS_ENV || 'sandbox';
const BASE       = ENV === 'production'
  ? 'https://api-gateway.ngenius-payments.com'
  : 'https://api-gateway.sandbox.ngenius-payments.com';
const REALM      = process.env.NGENIUS_REALM || (ENV === 'production' ? 'networkinternational' : 'ni');
const API_KEY    = process.env.NGENIUS_API_KEY;      // Service Account API key
const OUTLET_REF = process.env.NGENIUS_OUTLET_REF;   // Outlet UUID
const CURRENCY   = process.env.NGENIUS_CURRENCY || 'AED'; // sandbox outlets are usually AED
const RETURN_URL = process.env.PAYMENT_RETURN_URL || 'http://localhost:5000/payment_test.html';

// The single test "flight". Amount is fixed here on the server on purpose.
const TEST_FLIGHT = { id: 'test-ruh-dxb', title: 'Test Flight RUH -> DXB', amount: 1.00 };

function minorUnits(amount) { return Math.round(amount * 100); }

function assertConfigured(res) {
    if (!API_KEY || !OUTLET_REF) {
        res.status(500).json({ success: false, error: 'Gateway configuration missing.' });
        return false;
    }
    return true;
}

// ---- Step 1: obtain a short-lived access token ------------------------
// ---- N-Genius Authentication -------------------------------------------
async function getAccessToken() {
    const r = await fetch(`${BASE}/identity/auth/access-token`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/vnd.ni-identity.v1+json',
            'Accept': 'application/vnd.ni-identity.v1+json',
            'Authorization': `Basic ${API_KEY}`
        },
        body: JSON.stringify({ grant_type: 'client_credentials', realm: REALM })
    });
    if (!r.ok) throw new Error(`N-Genius Auth Failed: ${await r.text()}`);
    const data = await r.json();
    return data.access_token;
}

// ---- JWT Authentication Middleware -------------------------------------
// Ensures only logged-in users can initiate a checkout
async function verifyAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, error: 'Unauthorized.' });
    }
    try {
        const token = authHeader.split('Bearer ')[1];
        req.user = await admin.auth().verifyIdToken(token);
        next();
    } catch (error) {
        return res.status(401).json({ success: false, error: 'Invalid or expired token.' });
    }
}

// ---- STEP 1: Create Order ----------------------------------------------
router.post('/create-order', verifyAuth, async (req, res, next) => {
    if (!assertConfigured(res)) return;

    try {
        const { packageId } = req.body;
        if (!packageId) throw new Error("Missing package ID");

        // 1. ZERO-TRUST: Fetch Product directly from Firestore
        const productRef = db.collection('products').doc(packageId);
        const productSnap = await productRef.get();

        if (!productSnap.exists) throw new Error("Product not found");
        
        const productData = productSnap.data();
        if (productData.status !== 'active') throw new Error("Product is no longer active");

        // Extract native price array based on schema
        const targetAmount = productData.price.amount;
        const targetCurrency = productData.price.currency || 'SAR';
        const targetTitle = productData.title.en || 'Danah Travel Package';

        // 2. Generate Order Logic
        const token = await getAccessToken();
        const merchantOrderReference = `DANAH-${Date.now()}`;

        const orderBody = {
            action: 'SALE', // Capture immediately
            amount: { 
                currencyCode: targetCurrency, 
                value: minorUnits(targetAmount) 
            },
            merchantOrderReference,
            merchantAttributes: { redirectUrl: RETURN_URL },
            emailAddress: req.user.email
        };

        // 3. Dispatch to Gateway
        const r = await fetch(`${BASE}/transactions/outlets/${OUTLET_REF}/orders`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/vnd.ni-payment.v2+json',
                'Accept': 'application/vnd.ni-payment.v2+json'
            },
            body: JSON.stringify(orderBody)
        });
        
        const order = await r.json();
        if (!r.ok) return res.status(502).json({ success: false, error: 'Gateway rejected order', detail: order });

        const paymentUrl = order._links?.payment?.href;
        const reference = order.reference;

        if (!paymentUrl || !reference) {
            return res.status(502).json({ success: false, error: 'Invalid gateway response', detail: order });
        }

        // 4. Lock Order Intent in Database
        await db.collection('payment_orders').doc(reference).set({
            reference,
            merchantOrderReference,
            uid: req.user.uid,
            productId: packageId,
            productTitle: targetTitle,
            provider: 'ngenius',
            env: ENV,
            amount: targetAmount,
            currency: targetCurrency,
            state: 'INITIATED',
            createdAt: serverTs()
        });

        res.json({ success: true, paymentUrl, reference });

    } catch (error) { 
        res.status(400).json({ success: false, error: error.message });
    }
});

// ---- STEP 2: Verify Order Status ---------------------------------------
async function fetchOrderState(reference) {
    const token = await getAccessToken();
    const r = await fetch(`${BASE}/transactions/outlets/${OUTLET_REF}/orders/${reference}`, {
        headers: { 
            'Authorization': `Bearer ${token}`, 
            'Accept': 'application/vnd.ni-payment.v2+json' 
        }
    });
    const order = await r.json();
    const state = (order._embedded?.payment?.[0]?.state) || order.state || 'UNKNOWN';
    return { state, order };
}

router.get('/status/:ref', verifyAuth, async (req, res, next) => {
    if (!assertConfigured(res)) return;
    try {
        const reference = req.params.ref;
        const { state, order } = await fetchOrderState(reference);
        
        // Update local ledger
        await db.collection('payment_orders').doc(reference).set({ 
            state, 
            verifiedAt: serverTs() 
        }, { merge: true });

        res.json({ success: true, state, order });
    } catch (error) { 
        res.status(500).json({ success: false, error: error.message });
    }
});

// ---- Webhook: don't trust the body — re-query, then record -----------
// Configure the webhook + secret in the n-genius portal; verify its
// signature header here before trusting it (see "Consuming Webhooks").
// ---- STEP 3: Gateway Webhook (Asynchronous Fulfillment) ----------------
router.post('/webhook', async (req, res) => {
    try {
        const reference = req.body?.order?.reference || req.body?.reference || req.query.ref;
        if (reference) {
            const { state } = await fetchOrderState(reference);
            
            // Log webhook success securely
            await db.collection('payment_orders').doc(reference).set({ 
                state, 
                webhookAt: serverTs() 
            }, { merge: true });

            // TODO: If state === 'CAPTURED', trigger email receipt / ticket generation
        }
        res.status(200).send('ok'); // Acknowledge to stop gateway retries
    } catch (e) {
        console.error('[N-Genius Webhook Error]', e.message);
        res.status(200).send('ok');
    }
});

module.exports = router;