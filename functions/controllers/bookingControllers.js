const bookingService = require('../services/bookingService');

/**
 * Handles the HTTP request/response for creating a booking.
 */
exports.handleCreateBooking = async (req, res) => {
    try {
        // 1. Extract data from the HTTP request
        const bookingPayload = req.body;
        // Assuming middleware attached the decoded token to req.user
        const userId = req.user.uid; 

        // 2. Pass to the service layer
        const result = await bookingService.createBooking(bookingPayload, userId);

        // 3. Return the formatted HTTP response
        return res.status(201).json({
            success: true,
            message: 'Booking created successfully',
            data: result
        });

    } catch (error) {
        // 4. Handle HTTP errors
        console.error('[BookingController] Error creating booking:', error);
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
};