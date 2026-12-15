const express = require('express');
const cors = require('cors');

// Import route modules
const amadeusRoute = require('./routes/amadeus');
const adminRoute = require('./routes/admin');
const paymentsRoute = require('./routes/payments');
const bookingRoutes = require('./routes/bookingroutes'); 
const webhooksRoute = require('./routes/webhooks');

const createApp = () => {
  const app = express();

  app.use(cors({ origin: true }));
  app.use(express.json());

  // ARCHITECTURE FIX: Gracefully handle both export styles
  // If the file exports { router }, it uses .router. Otherwise, it uses the module directly.
  app.use('/api/flights', amadeusRoute.router || amadeusRoute);
  app.use('/api/admin', adminRoute.router || adminRoute);
  app.use('/api/payments', paymentsRoute.router || paymentsRoute);
  app.use('/api/bookings', bookingRoutes.router || bookingRoutes);
  app.use('/api/webhooks', webhooksRoute.router || webhooksRoute);

  // Global Error Handler
  app.use((err, req, res, next) => {
    console.error('Unhandled Route Error:', err.stack || err.message);
    res.status(err.status || 500).json({
      error: err.message || 'Internal Server Error'
    });
  });

  return app;
};

module.exports = createApp;