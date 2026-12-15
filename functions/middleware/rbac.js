const admin = require('firebase-admin');

/**
 * 1. Identity Verification (Authentication)
 * Extracts the JWT from the Authorization header and verifies its cryptographic signature.
 */
const authenticate = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ 
            success: false, 
            error: 'Unauthorized: Missing or malformed Bearer token.' 
        });
    }

    const idToken = authHeader.split('Bearer ')[1];

    try {
        // Verifies token authenticity via Firebase Admin SDK
        const decodedToken = await admin.auth().verifyIdToken(idToken);
        
        // Mutate the request object to include the verified user payload for downstream routes
        req.user = decodedToken; 
        next();
    } catch (error) {
        console.error('[Auth Middleware] JWT Verification Failed:', error.message);
        return res.status(401).json({ 
            success: false, 
            error: 'Unauthorized: Expired or invalid token.' 
        });
    }
};

/**
 * 2. Strict Admin Gatekeeper (Authorization)
 * Rejects the request if the 'admin' custom claim is missing or false.
 */
const requireAdmin = (req, res, next) => {
    if (!req.user || req.user.admin !== true) {
        console.warn(`[RBAC Violation] UID ${req.user?.uid} attempted unauthorized Admin access.`);
        return res.status(403).json({ 
            success: false, 
            error: 'Forbidden: Insufficient privileges (Admin clearance required).' 
        });
    }
    next();
};

/**
 * 3. HR / Tier-2 Gatekeeper (Authorization)
 * Allows access if the user is HR or possesses higher Admin clearance.
 */
const requireHR = (req, res, next) => {
    if (!req.user || (req.user.hr !== true && req.user.admin !== true)) {
        console.warn(`[RBAC Violation] UID ${req.user?.uid} attempted unauthorized HR access.`);
        return res.status(403).json({ 
            success: false, 
            error: 'Forbidden: Insufficient privileges (HR clearance required).' 
        });
    }
    next();
};

module.exports = {
    authenticate,
    requireAdmin,
    requireHR
};