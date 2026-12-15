const admin = require('firebase-admin');

/**
 * Middleware to verify Firebase ID tokens passed in the Authorization header.
 * Expected format: Bearer <JWT>
 */
const verifyAuthToken = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            success: false,
            error: 'Unauthorized: No token provided.'
        });
    }

    const token = authHeader.split('Bearer ')[1];

    try {
        const decodedToken = await admin.auth().verifyIdToken(token);
        req.user = decodedToken; // Attach user claims (uid, email, etc.) to request
        next();
    } catch (error) {
        console.error('[AuthMiddleware] Token verification failed:', error.message);
        return res.status(401).json({
            success: false,
            error: 'Unauthorized: Invalid or expired token.'
        });
    }
};

module.exports = {
    verifyAuthToken
};