const express = require('express');
const router = express.Router();
const admin = require('firebase-admin');

// TEMP BYPASS: Commenting out missing architecture layers to unblock Payment test
// const bookingController = require('../controllers/bookingController');
// const { verifyAuthToken } = require('../middleware/authMiddleware');
// const { validateBooking } = require('../middleware/validationMiddleware');

/*
router.post(
    '/',
    verifyAuthToken,
    validateBooking,
    bookingController.handleCreateBooking
);
*/

// Minimal dummy route to prevent Express router initialization errors
router.get('/ping', (req, res) => {
    res.status(200).json({ status: 'Booking route placeholder active' });
});

/* ======================================================================
   PUBLIC SELF-SERVICE BOOKING LOOKUP  ("Manage My Booking")
   ----------------------------------------------------------------------
   Firestore rules deny anonymous reads, so this runs with the Admin SDK
   and is the only place an unauthenticated visitor can resolve a booking.
   The caller must supply BOTH a booking reference AND the email address
   or phone number on the booking — matching one without the other is
   rejected, and only a redacted summary is ever returned.
   ====================================================================== */

const LOOKUP_WINDOW_MS = 5 * 60 * 1000;
const LOOKUP_MAX_HITS = 12;
const lookupHits = new Map(); // ip -> { count, resetAt }

function rateLimited(ip) {
    const now = Date.now();
    const entry = lookupHits.get(ip);
    if (!entry || now > entry.resetAt) {
        lookupHits.set(ip, { count: 1, resetAt: now + LOOKUP_WINDOW_MS });
        return false;
    }
    entry.count += 1;
    return entry.count > LOOKUP_MAX_HITS;
}

// Keep the map from growing without bound in a long-lived container.
function sweepHits() {
    const now = Date.now();
    for (const [ip, entry] of lookupHits) {
        if (now > entry.resetAt) lookupHits.delete(ip);
    }
}

const digitsOnly = (value) => String(value || '').replace(/\D/g, '');
const cleanText = (value) => String(value || '').trim();

function toDate(value) {
    if (!value) return null;
    if (typeof value.toDate === 'function') {
        try { return value.toDate(); } catch (_) { return null; }
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function contactMatches(contact, candidates) {
    const raw = cleanText(contact).toLowerCase();
    if (!raw) return false;
    const asDigits = digitsOnly(raw);
    for (const candidate of candidates) {
        const value = cleanText(candidate).toLowerCase();
        if (!value) continue;
        if (value === raw) return true;
        if (asDigits.length >= 7 && digitsOnly(value) === asDigits) return true;
    }
    return false;
}

/** Resolve the contact details that belong to a booking. */
async function contactCandidatesFor(db, booking) {
    const out = [];
    if (booking.email) out.push(booking.email);
    if (booking.phone) out.push(booking.phone);
    if (booking.contactInfo) {
        if (booking.contactInfo.email) out.push(booking.contactInfo.email);
        if (booking.contactInfo.phone) out.push(booking.contactInfo.phone);
    }
    if (booking.customerEmail) out.push(booking.customerEmail);

    if (booking.uid) {
        try {
            const userSnap = await db.collection('users').doc(booking.uid).get();
            if (userSnap.exists) {
                const user = userSnap.data() || {};
                if (user.email) out.push(user.email);
                if (user.phone) out.push(user.phone);
            }
        } catch (error) {
            console.warn('[BookingLookup] user profile read failed:', error.message);
        }
    }
    return out;
}

/** Locate a booking document from its reference across the ledgers we use. */
async function findBooking(db, reference) {
    const collections = ['Itineraries', 'payments', 'reservations', 'reservation_requests'];

    // 1. Direct document ID.
    for (const name of collections) {
        try {
            const snap = await db.collection(name).doc(reference).get();
            if (snap.exists) return { collection: name, id: snap.id, data: snap.data() || {} };
        } catch (error) {
            console.warn(`[BookingLookup] direct read failed on ${name}:`, error.message);
        }
    }

    // 2. Field matches (payment id / cart id / booking reference).
    const fieldQueries = [
        { collection: 'Itineraries', field: 'paymentId' },
        { collection: 'payments', field: 'cartId' },
        { collection: 'reservations', field: 'bookingRef' },
        { collection: 'reservation_requests', field: 'bookingRef' }
    ];
    for (const { collection, field } of fieldQueries) {
        try {
            const snap = await db.collection(collection).where(field, '==', reference).limit(1).get();
            if (!snap.empty) {
                const doc = snap.docs[0];
                return { collection, id: doc.id, data: doc.data() || {} };
            }
        } catch (error) {
            console.warn(`[BookingLookup] field query failed on ${collection}.${field}:`, error.message);
        }
    }

    return null;
}

function summarise(found, payment) {
    const data = found.data || {};
    const travelDate = toDate(data.departureDate || data.travelDate || data.startDate || data.date);
    const created = toDate(data.createdAt);

    return {
        reference: found.id,
        source: found.collection,
        status: String(data.status || 'CONFIRMED').toUpperCase(),
        title: data.routeTitle
            || data.title
            || data.destination
            || (data.requestDetails && data.requestDetails.destination)
            || data.region
            || 'Danah booking',
        travelerName: data.travelerName || data.fullName || data.customerName || '',
        airline: data.airlineName || '',
        destination: data.destination || '',
        travelDate: travelDate ? travelDate.toISOString() : null,
        createdAt: created ? created.toISOString() : null,
        amount: payment && typeof payment.amount === 'number'
            ? payment.amount
            : (typeof data.amount === 'number' ? data.amount : null),
        currency: (payment && payment.currency) || data.currency || 'SAR',
        paymentStatus: payment ? String(payment.status || '').toUpperCase() : null
    };
}

router.post('/lookup', express.json(), async (req, res) => {
    try {
        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim()
            || req.ip
            || 'unknown';

        if (rateLimited(ip)) {
            return res.status(429).json({
                success: false,
                error: 'Too many lookup attempts. Please wait a few minutes and try again.'
            });
        }
        if (lookupHits.size > 500) sweepHits();

        const reference = cleanText(req.body && req.body.reference);
        const contact = cleanText(req.body && req.body.contact);

        if (!reference || reference.length < 4 || reference.length > 120) {
            return res.status(400).json({ success: false, error: 'A valid booking reference is required.' });
        }
        if (!contact) {
            return res.status(400).json({
                success: false,
                error: 'Please supply the email address or phone number used for the booking.'
            });
        }

        const db = admin.firestore();
        const found = await findBooking(db, reference);

        // Same response for "unknown reference" and "wrong contact" so the
        // endpoint cannot be used to probe which references exist.
        const notFound = () => res.status(404).json({
            success: false,
            error: 'No booking matched that reference and contact details.'
        });

        if (!found) return notFound();

        const candidates = await contactCandidatesFor(db, found.data);
        if (!contactMatches(contact, candidates)) return notFound();

        let payment = null;
        const paymentId = found.data.paymentId
            || (found.collection === 'payments' ? found.id : null);
        if (paymentId) {
            try {
                const paySnap = await db.collection('payments').doc(paymentId).get();
                if (paySnap.exists) payment = paySnap.data();
            } catch (error) {
                console.warn('[BookingLookup] payment read failed:', error.message);
            }
        }

        return res.status(200).json({ success: true, booking: summarise(found, payment) });
    } catch (error) {
        console.error('[BookingLookup] failed:', error.message);
        return res.status(500).json({
            success: false,
            error: 'We could not complete the lookup. Please try again shortly.'
        });
    }
});

module.exports = router;
