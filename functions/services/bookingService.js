const { db } = require('../config/firebase');

/**
 * Executes core business logic for creating a booking.
 * @param {Object} bookingPayload - Validated booking data.
 * @param {string} userId - The ID of the authenticated user making the request.
 * @returns {Object} The generated booking record.
 */
exports.createBooking = async (bookingPayload, userId) => {
    // 1. Enforce business rules
    if (!bookingPayload.flightId) {
        throw new Error('Flight ID is required to create a booking.');
    }

    // 2. Format the data for Firestore
    const newBooking = {
        ...bookingPayload,
        userId: userId,
        status: 'PENDING',
        createdAt: new Date().toISOString()
    };

    // 3. Execute the database write
    const docRef = await db.collection('bookings').add(newBooking);

    // 4. Return the result to the caller
    return {
        bookingId: docRef.id,
        ...newBooking
    };
};