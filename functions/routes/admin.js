const express = require('express');
const router = express.Router();
const admin = require('firebase-admin');

/**
 * Middleware: Verify Firebase ID Token and extract user context.
 */
async function authenticateUser(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token.' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    return res.status(401).json({ error: 'Unauthorized: Invalid token signature.' });
  }
}

/**
 * Middleware: Enforce Role-Based Access Control (RBAC).
 */
function requireRole(roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: Insufficient privileges.' });
    }
    next();
  };
}

router.use(authenticateUser);

/**
 * GET /api/admin/users
 * Lists user accounts (Admin/HR only).
 */
router.get('/users', requireRole(['admin', 'hr']), async (req, res, next) => {
  try {
    const listUsersResult = await admin.auth().listUsers(100);
    const users = listUsersResult.users.map((u) => ({
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      customClaims: u.customClaims || {}
    }));
    return res.status(200).json({ users });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/admin/roles
 * Assigns custom claims (role) to a target UID (Admin only).
 */
router.post('/roles', requireRole(['admin']), async (req, res, next) => {
  const { uid, role } = req.body;
  if (!uid || !role) {
    return res.status(400).json({ error: 'Payload must include uid and role.' });
  }

  try {
    await admin.auth().setCustomUserClaims(uid, { role });
    await admin.firestore().collection('users').doc(uid).set(
      {
        role,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedBy: req.user.uid
      },
      { merge: true }
    );

    return res.status(200).json({ success: true, uid, role });
  } catch (error) {
    return next(error);
  }
});

module.exports = { router };