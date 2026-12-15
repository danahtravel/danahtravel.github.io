const express = require('express');
const router = express.Router();
const admin = require('firebase-admin');
const crypto = require('crypto');

const getDb = () => admin.firestore();
const serverTs = () => admin.firestore.FieldValue.serverTimestamp();

/**
 * Middleware: Verify HMAC SHA-256 signature for incoming webhooks.
 * Reads directly from process.env (populated via .env / .env.danahtravel836)
 */
function verifyWebhookSignature(req, res, next) {
  const signature = req.headers['x-signature'] || req.headers['x-hub-signature-256'];
  const secret = process.env.WEBHOOK_SIGNING_SECRET;

  if (!secret || !signature) {
    console.error('[Webhook Security] Missing webhook signing secret or signature header.');
    return res.status(401).json({ error: 'Missing webhook signature or secret.' });
  }

  const hmac = crypto.createHmac('sha256', secret);
  const digest = `sha256=${hmac.update(JSON.stringify(req.body)).digest('hex')}`;

  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(digest))) {
    console.error('[Webhook Security] Invalid signature detected.');
    return res.status(401).json({ error: 'Invalid payload signature.' });
  }

  next();
}

/**
 * Helper: Log incoming webhook payload to audit ledger.
 */
async function logWebhookEvent(source, eventType, payload, status = 'RECEIVED') {
  try {
    await getDb().collection('webhook_logs').add({
      source,
      eventType,
      payload,
      status,
      receivedAt: serverTs()
    });
  } catch (err) {
    console.error('[Webhook Audit Log Error]', err.message);
  }
}

router.use(verifyWebhookSignature);

/**
 * POST /api/webhooks/flight-updates
 */
router.post('/flight-updates', async (req, res) => {
  const payload = req.body;
  const eventType = payload.eventType || 'SCHEDULE_CHANGE';

  res.status(200).json({ received: true });

  try {
    await logWebhookEvent('AMADEUS_GDS', eventType, payload, 'PROCESSING');

    const { flightNumber, status, newDepartureTime } = payload;

    if (flightNumber) {
      const snapshot = await getDb()
        .collection('Itineraries')
        .where('flightNumber', '==', flightNumber)
        .where('status', '==', 'CONFIRMED')
        .get();

      if (!snapshot.empty) {
        const batch = getDb().batch();
        snapshot.docs.forEach((doc) => {
          batch.update(doc.ref, {
            'flightStatus.state': status || 'UPDATED',
            'flightStatus.updatedDeparture': newDepartureTime || null,
            'flightStatus.lastSync': serverTs()
          });
        });
        await batch.commit();
      }
    }

    await logWebhookEvent('AMADEUS_GDS', eventType, payload, 'COMPLETED');
  } catch (error) {
    console.error('[Flight Webhook Sync Error]', error.message);
    await logWebhookEvent('AMADEUS_GDS', eventType, payload, 'FAILED');
  }
});

/**
 * POST /api/webhooks/supplier-notifications
 */
router.post('/supplier-notifications', async (req, res) => {
  const payload = req.body;
  await logWebhookEvent('SUPPLIER', payload.event || 'GENERIC', payload, 'COMPLETED');
  return res.status(200).json({ status: 'ACK' });
});

module.exports = {
  router
};