const Joi = require('joi');

/**
 * 1. Define the Joi schema for booking payload validation.
 */
const bookingValidationSchema = Joi.object({
    flightId: Joi.string().required().messages({
        'any.required': 'Flight ID is a mandatory field.',
        'string.empty': 'Flight ID cannot be empty.'
    }),
    seatNumber: Joi.string().optional().allow(null, ''),
    passengerName: Joi.string().min(2).max(100).required().messages({
        'string.min': 'Passenger name must be at least 2 characters long.',
        'any.required': 'Passenger name is required.'
    }),
    totalAmount: Joi.number().positive().required().messages({
        'number.base': 'Total amount must be a numeric value.',
        'number.positive': 'Total amount must be greater than zero.'
    })
});

/**
 * 2. Generic validation middleware factory.
 * @param {Joi.ObjectSchema} schema - The Joi schema to validate against.
 */
const validateBody = (schema) => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req.body, { 
            abortEarly: false, // Return all validation errors at once
            stripUnknown: true // Remove properties not defined in the schema
        });

        if (error) {
            const errorDetails = error.details.map(detail => detail.message);
            return res.status(400).json({
                success: false,
                error: 'Validation failed',
                details: errorDetails
            });
        }

        // Replace req.body with the sanitized and validated values
        req.body = value;
        next();
    };
};

module.exports = {
    validateBooking: validateBody(bookingValidationSchema)
};