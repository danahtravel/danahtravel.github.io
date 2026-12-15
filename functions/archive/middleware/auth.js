const admin = require('firebase-admin');

const requireRole = (role) => async (req, res, next) => {
  const token = req.headers.authorization?.split('Bearer ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized request' });

  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    if (decodedToken[role] === true) {
      req.user = decodedToken; // Inject user context for the controller
      return next();
    }
    return res.status(403).json({ error: 'Insufficient backend permissions' });
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

module.exports = { requireRole };