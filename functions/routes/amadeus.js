const express = require('express');
const router = express.Router();
const axios = require('axios');

const AMADEUS_MISSING_CODE = 'AMADEUS_CREDENTIALS_MISSING';

/**
 * Reads the Amadeus OAuth2 client credentials from the runtime environment.
 * Configure them with `firebase functions:secrets:set` (Secret Manager exposes
 * secrets to the container as process.env.<KEY_NAME>).
 */
function getAmadeusCredentials() {
  const clientId = (process.env.AMADEUS_CLIENT_ID || '').trim();
  const clientSecret = (process.env.AMADEUS_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

let cachedToken = null;
let tokenExpiration = 0;

/**
 * Obtains or reuses an OAuth2 access token for the Amadeus API.
 */
async function getAmadeusToken() {
  const now = Date.now();
  if (cachedToken && now < tokenExpiration - 60000) {
    return cachedToken;
  }

  const credentials = getAmadeusCredentials();
  if (!credentials) {
    const err = new Error('Flight search is not configured on the server. Please contact support.');
    err.code = AMADEUS_MISSING_CODE;
    err.status = 500;
    throw err;
  }

  const { clientId, clientSecret } = credentials;
  const amadeusHost = process.env.AMADEUS_HOST || 'test.api.amadeus.com';

  const params = new URLSearchParams();
  params.append('grant_type', 'client_credentials');
  params.append('client_id', clientId);
  params.append('client_secret', clientSecret);

  try {
    const response = await axios.post(
      `https://${amadeusHost}/v1/security/oauth2/token`,
      params.toString(),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }
    );

    cachedToken = response.data.access_token;
    tokenExpiration = now + response.data.expires_in * 1000;
    return cachedToken;
  } catch (error) {
    console.error('Amadeus Auth Failure:', error.response?.data || error.message);
    throw new Error('Failed to authenticate with GDS provider.');
  }
}

/**
 * GET /api/flights/search
 * Searches flight offers via Amadeus GDS.
 */
router.get('/search', async (req, res, next) => {
  try {
    const { origin, destination, departureDate, returnDate, adults = 1 } = req.query;

    if (!origin || !destination || !departureDate) {
      return res.status(400).json({
        error: 'Missing required query parameters: origin, destination, departureDate'
      });
    }

    const token = await getAmadeusToken();
    const amadeusHost = process.env.AMADEUS_HOST || 'test.api.amadeus.com';

    const queryParams = {
      originLocationCode: origin,
      destinationLocationCode: destination,
      departureDate,
      adults,
      currencyCode: 'JOD'
    };

    if (returnDate) {
      queryParams.returnDate = returnDate;
    }

    const response = await axios.get(
      `https://${amadeusHost}/v2/shopping/flight-offers`,
      {
        headers: { Authorization: `Bearer ${token}` },
        params: queryParams
      }
    );

    return res.status(200).json(response.data);
  } catch (error) {
    return next(error);
  }
});

module.exports = {
  router
};