const express = require('express');
const cors = require('cors'); // <--- 1. Import CORS
const { randomUUID, timingSafeEqual } = require('node:crypto');
const router = express.Router();
router.use(cors({ origin: true }));
const admin = require('firebase-admin');
const { authenticate, requireAdmin } = require('../middleware/rbac');

const getDb = () => admin.firestore();
const serverTs = () => admin.firestore.FieldValue.serverTimestamp();

/* ======================================================================
   SINGLE-GATEWAY ARCHITECTURE (SNB ePay Agreement Clause 8-12)
   ----------------------------------------------------------------------
   Only ONE payment gateway may be active on https://danahtravel.com/ at a
   time. Supported active values:
       snb_mpgs     - Direct Saudi National Bank MPGS Hosted Checkout
       moyasar_psp  - SNB via Moyasar PSP
   N-Genius is permanently disabled (see ngeniusDisabled below).
   Default resolves to snb_mpgs automatically when SNB_MERCHANT_ID and
   SNB_API_PASSWORD are present; otherwise moyasar_psp.
   ====================================================================== */
const SNB_GATEWAY_ID = 'snb_mpgs';
const MOYASAR_GATEWAY_ID = 'moyasar_psp';
const SNB_MCC = '4722'; // Travel Agencies & Tour Operators
const SNB_DEFAULT_BASE_URL = 'https://ap-gateway.mastercard.com';
const SNB_DEFAULT_API_VERSION = '73';
const SAFE_DOC_ID = /^[A-Za-z0-9_.\-]{1,128}$/;
const ALLOWED_SOURCE_COLLECTIONS = new Set(['products', 'inventory', 'hotels']);

function pickString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && isFinite(value)) return String(value);
  }
  return '';
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a == null ? '' : a));
  const bufB = Buffer.from(String(b == null ? '' : b));
  if (bufA.length !== bufB.length) return false;
  try {
    return timingSafeEqual(bufA, bufB);
  } catch (_) {
    return false;
  }
}

function makeBookingRef() {
  return `BK-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;
}

function getSnbConfig() {
  const merchantId = typeof process.env.SNB_MERCHANT_ID === 'string' ? process.env.SNB_MERCHANT_ID.trim() : '';
  const apiPassword = typeof process.env.SNB_API_PASSWORD === 'string' ? process.env.SNB_API_PASSWORD.trim() : '';
  if (!merchantId || !apiPassword) return null;
  const baseUrl = (process.env.SNB_MPGS_BASE_URL || SNB_DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const apiVersion = (process.env.SNB_MPGS_API_VERSION || SNB_DEFAULT_API_VERSION).trim();
  const merchantName = (process.env.SNB_MERCHANT_NAME || 'Danah Travel & Tourism').trim();
  return { merchantId, apiPassword, baseUrl, apiVersion, merchantName };
}

function resolveActivePaymentGateway() {
  const configured = String(process.env.ACTIVE_PAYMENT_GATEWAY || '').trim().toLowerCase();
  const snb = getSnbConfig();
  if (configured === SNB_GATEWAY_ID) {
    if (snb) return SNB_GATEWAY_ID;
    console.warn('[Payments] ACTIVE_PAYMENT_GATEWAY=snb_mpgs but SNB credentials are missing; falling back to moyasar_psp.');
    return MOYASAR_GATEWAY_ID;
  }
  if (configured === MOYASAR_GATEWAY_ID) return MOYASAR_GATEWAY_ID;
  if (configured && configured !== 'auto') {
    console.warn(`[Payments] Unsupported ACTIVE_PAYMENT_GATEWAY="${configured}" ignored (single-gateway rule Clause 8-12).`);
  }
  return snb ? SNB_GATEWAY_ID : MOYASAR_GATEWAY_ID;
}

function snbConfigMissingError(isAr) {
  return {
    success: false,
    code: 'SNB_CONFIG_MISSING',
    error: isAr
      ? 'بوابة البنك الأهلي السعودي غير مهيأة على الخادم. يرجى التواصل مع الدعم.'
      : 'SNB ePay is not configured on the server. Please contact support.'
  };
}

function snbAuthHeader(cfg) {
  return `Basic ${Buffer.from(`merchant.${cfg.merchantId}:${cfg.apiPassword}`).toString('base64')}`;
}

function snbMerchantBase(cfg) {
  const trimmed = cfg.baseUrl.replace(/\/+$/, '');
  if (/\/api\/rest\/version\/\d+\/merchant\/[^/]+$/i.test(trimmed)) return trimmed;
  if (/\/api\/rest\/version\/\d+$/i.test(trimmed)) return `${trimmed}/merchant/${encodeURIComponent(cfg.merchantId)}`;
  return `${trimmed}/api/rest/version/${encodeURIComponent(cfg.apiVersion)}/merchant/${encodeURIComponent(cfg.merchantId)}`;
}

function snbCheckoutJsUrl(cfg) {
  let origin = SNB_DEFAULT_BASE_URL;
  try { origin = new URL(cfg.baseUrl).origin; } catch (_) {}
  return `${origin}/checkout/version/${encodeURIComponent(cfg.apiVersion)}/checkout.js`;
}

async function snbRequest(cfg, path, method, body) {
  const response = await fetch(`${snbMerchantBase(cfg)}${path}`, {
    method,
    headers: {
      'Authorization': snbAuthHeader(cfg),
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text().catch(() => '');
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch (_) {}
  if (!response.ok) {
    const detail = data?.error?.explanation || data?.error?.cause || data?.error?.field || text.slice(0, 300) || `HTTP ${response.status}`;
    const err = new Error(`SNB MPGS ${method} ${path} failed (${response.status}): ${detail}`);
    err.status = response.status;
    err.gatewayResponse = data;
    throw err;
  }
  return data;
}

function buildSnbReturnUrl(candidate, orderId, isCancel) {
  let origin = (process.env.PUBLIC_SITE_ORIGIN || 'https://danahtravel.com').replace(/\/+$/, '');
  try {
    if (candidate) {
      const parsed = new URL(String(candidate).trim());
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') origin = parsed.origin;
    }
  } catch (_) {}
  const params = new URLSearchParams();
  params.set('gateway', SNB_GATEWAY_ID);
  params.set('orderId', orderId);
  if (isCancel) params.set('cancelled', '1');
  return `${origin}/payment_status/?${params.toString()}`;
}

function normalizeCustomer(customer, user) {
  const c = customer && typeof customer === 'object' ? customer : {};
  const fullName = pickString(c.name, c.fullName, user?.name, user?.displayName);
  const parts = fullName.split(/\s+/).filter(Boolean);
  const firstName = parts.shift() || 'Danah';
  const lastName = parts.join(' ') || 'Traveler';
  const email = pickString(c.email, user?.email);
  const phone = pickString(c.phone, c.mobile, user?.phone_number);
  const addrRaw = c.address && typeof c.address === 'object'
    ? c.address
    : (c.billingAddress && typeof c.billingAddress === 'object' ? c.billingAddress : {});
  const country = (pickString(addrRaw.country, 'SA').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2)) || 'SA';
  return {
    fullName: fullName || `${firstName} ${lastName}`.trim(),
    firstName,
    lastName,
    email,
    phone,
    address: {
      street1: pickString(addrRaw.street1, addrRaw.street, addrRaw.line1, addrRaw.address1),
      city: pickString(addrRaw.city),
      state: pickString(addrRaw.state, addrRaw.province, addrRaw.region),
      postcode: pickString(addrRaw.postcode, addrRaw.zip, addrRaw.postalCode),
      country
    }
  };
}

function extractSnbTransactions(response) {
  const out = [];
  const push = (item) => {
    if (!item || typeof item !== 'object') return;
    if (item.transaction && typeof item.transaction === 'object') out.push(item.transaction);
    else out.push(item);
  };
  if (Array.isArray(response?.transaction)) response.transaction.forEach(push);
  else if (response?.transaction) push(response.transaction);
  if (Array.isArray(response?.order?.transaction)) response.order.transaction.forEach(push);
  return out;
}

function parseSnbAmount(value) {
  if (value == null) return NaN;
  if (typeof value === 'number') return isFinite(value) ? value : NaN;
  const n = parseFloat(String(value).replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? NaN : n;
}

function toMinorUnits(value) {
  const n = parseSnbAmount(value);
  return isNaN(n) ? NaN : Math.round(n * 100);
}

function extract3DSecure(response, primaryPayment) {
  const candidates = [
    primaryPayment?.authentication?.['3DSecure'],
    primaryPayment?.authentication?.threeDSecure,
    primaryPayment?.['3DSecure'],
    primaryPayment?.threeDSecure,
    response?.authentication?.['3DSecure'],
    response?.authentication?.threeDSecure,
    response?.['3DSecure'],
    response?.order?.authentication?.['3DSecure'],
    response?.order?.authentication?.threeDSecure
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object' && Object.keys(candidate).length > 0) return candidate;
  }
  return null;
}

function is3DSConfirmed(threeDSecure) {
  if (!threeDSecure || typeof threeDSecure !== 'object') return false;
  const enrolled = String(threeDSecure.enrolled || threeDSecure.authenticationStatus || threeDSecure.status || '').toUpperCase();
  if (['N', 'U', 'UNKNOWN', 'FAILED', 'DECLINED', 'REJECTED'].includes(enrolled)) return false;
  return !!(threeDSecure.eci || threeDSecure.authenticationToken || threeDSecure.transactionId || threeDSecure.version || threeDSecure.xid || threeDSecure.enrolled);
}

function summarizeSnbOrder(response, paymentData) {
  const order = response && response.order && typeof response.order === 'object' ? response.order : {};
  const txs = extractSnbTransactions(response);
  const paymentTxs = txs.filter((tx) => String(tx.type || '').toUpperCase() === 'PAYMENT');
  const primaryPayment = paymentTxs.find((tx) => String(tx.result || '').toUpperCase() === 'SUCCESS') || paymentTxs[0] || null;
  const result = String(response?.result || primaryPayment?.result || '').toUpperCase();
  const orderStatus = String(order.status || response?.status || primaryPayment?.status || '').toUpperCase();
  const verifiedMinor = toMinorUnits(order.amount != null ? order.amount : (primaryPayment ? primaryPayment.amount : null));
  const expectedMinor = Math.round(Number(paymentData?.amount || 0) * 100);
  const currency = String(order.currency || response?.currency || 'SAR').toUpperCase();
  const amountMatches = expectedMinor > 0 ? (!isNaN(verifiedMinor) && verifiedMinor === expectedMinor) : true;
  const currencyMatches = !currency || currency === 'SAR';
  const threeDSecure = extract3DSecure(response, primaryPayment);
  return {
    order, txs, paymentTxs, primaryPayment, result, orderStatus,
    verifiedMinor, expectedMinor, currency, amountMatches, currencyMatches, threeDSecure
  };
}

function buildSnbSettlement(summary) {
  const tx = summary.primaryPayment || {};
  const source = tx.source || summary.order?.source || {};
  const scheme = pickString(source.scheme, source.cardType, source.brand).toLowerCase() || null;
  const rawLast4 = pickString(
    source.last4,
    source.lastFour,
    source.last4Digits,
    String(source.number || '').replace(/\D/g, '').slice(-4)
  );
  const last4 = rawLast4 ? rawLast4.slice(-4) : null;
  const authorizationCode = pickString(
    tx.authorizationCode,
    tx.acquirer?.authorizationCode,
    summary.order?.authorizationCode,
    summary.order?.acquirer?.authorizationCode
  ) || null;
  const tds = summary.threeDSecure || {};
  return {
    authorizationCode,
    transactionId: pickString(tx.id, tx.transactionId, summary.order?.transactionId) || null,
    cardScheme: scheme,
    cardLast4: last4,
    maskedCard: last4 ? `•••• ${last4}` : null,
    threeDSecureVerified: summary.threeDSecureConfirmed === true,
    threeDSecure: {
      eci: tds.eci || null,
      version: tds.version || null,
      transactionId: tds.transactionId || null
    },
    fulfillmentSla: 'instant_to_24h'
  };
}

async function reconcileSnbRefunds(paymentRef, retrieved, paymentData) {
  const refundTxs = extractSnbTransactions(retrieved).filter(
    (tx) => String(tx.type || '').toUpperCase() === 'REFUND' && String(tx.result || '').toUpperCase() === 'SUCCESS'
  );
  if (!refundTxs.length) return;
  const totalRefund = Math.round(refundTxs.reduce((sum, tx) => sum + (parseSnbAmount(tx.amount) || 0), 0) * 100) / 100;
  if (totalRefund <= 0) return;
  const existing = Math.round(Number(paymentData.refundedAmount || 0) * 100) / 100;
  if (Math.abs(totalRefund - existing) < 0.001) return;
  const paid = Number(paymentData.amount || 0);
  const fullyRefunded = totalRefund >= paid - 0.001;
  await paymentRef.set({
    refundedAmount: totalRefund,
    status: fullyRefunded ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
    refundMethod: SNB_GATEWAY_ID,
    refundUpdatedAt: serverTs(),
    updatedAt: serverTs()
  }, { merge: true });
}

async function settleSnbOrderFromRetrieved(paymentSnap, retrieved) {
  const paymentData = paymentSnap.data() || {};
  const summary = summarizeSnbOrder(retrieved, paymentData);
  const isSuccess = summary.result === 'SUCCESS' || ['CAPTURED', 'PAID', 'PURCHASED'].includes(summary.orderStatus);

  if (!isSuccess) {
    const terminalFail = ['FAILURE', 'FAILED', 'CANCELLED', 'CANCELED', 'EXPIRED', 'VOIDED'].includes(summary.result)
      || ['FAILED', 'CANCELLED', 'EXPIRED', 'VOIDED'].includes(summary.orderStatus);
    if (terminalFail) {
      const liveStatus = String(paymentData.status || '').toUpperCase();
      if (!SETTLED_STATES.has(liveStatus)) {
        await paymentSnap.ref.set({
          status: summary.result === 'FAILURE' ? 'FAILED' : (summary.orderStatus || 'FAILED'),
          updatedAt: serverTs()
        }, { merge: true });
      }
    }
    return { success: false, summary, code: 'SNB_NOT_SUCCESS' };
  }

  if (!summary.amountMatches) {
    await paymentSnap.ref.set({
      status: 'AMOUNT_MISMATCH',
      verifiedMinor: summary.verifiedMinor,
      expectedMinor: summary.expectedMinor,
      updatedAt: serverTs()
    }, { merge: true });
    return { success: false, summary, code: 'AMOUNT_MISMATCH' };
  }

  if (!summary.currencyMatches) {
    await paymentSnap.ref.set({
      status: 'CURRENCY_MISMATCH',
      verifiedCurrency: summary.currency,
      updatedAt: serverTs()
    }, { merge: true });
    return { success: false, summary, code: 'CURRENCY_MISMATCH' };
  }

  const threeDSecureConfirmed = is3DSConfirmed(summary.threeDSecure);
  summary.threeDSecureConfirmed = threeDSecureConfirmed;
  if (!threeDSecureConfirmed) {
    return { success: false, summary, code: 'SNB_3DS_UNVERIFIED' };
  }

  const settlement = buildSnbSettlement(summary);
  const tx = summary.primaryPayment || {};
  await fulfillPaidOrder(
    paymentSnap.ref,
    {
      gateway: SNB_GATEWAY_ID,
      status: 'CAPTURED',
      orderId: paymentData.orderId || paymentSnap.id,
      result: summary.result,
      orderStatus: summary.orderStatus,
      transactionId: settlement.transactionId,
      authorizationCode: settlement.authorizationCode,
      cardScheme: settlement.cardScheme,
      cardLast4: settlement.cardLast4,
      threeDSecureVerified: true,
      verifiedAt: new Date().toISOString()
    },
    'CAPTURED',
    settlement
  );

  await reconcileSnbRefunds(paymentSnap.ref, retrieved, paymentData);
  return { success: true, summary, settlement };
}

const MOYASAR_API_BASE = 'https://api.moyasar.com/v1';

/* ======================================================================
   MOYASAR CREDENTIALS
   ----------------------------------------------------------------------
   The secret is read from the function's runtime environment.
   Configure it once with:
       firebase functions:secrets:set MOYASAR_SECRET_KEY
   which exposes it to the container as process.env.MOYASAR_SECRET_KEY.
   ====================================================================== */
function getMoyasarSecretKey() {
  const key = process.env.MOYASAR_SECRET_KEY;
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  return trimmed ? trimmed : null;
}

function moyasarAuthHeader(secretKey) {
  return `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`;
}

const MISSING_KEY_CODE = 'MOYASAR_SECRET_KEY_MISSING';

function missingKeyError(isAr) {
  return {
    success: false,
    code: MISSING_KEY_CODE,
    error: isAr
      ? 'بوابة الدفع غير مهيأة على الخادم. يرجى التواصل مع الدعم.'
      : 'Payment gateway is not configured on the server. Please contact support.'
  };
}

/* ======================================================================
   LEDGER STATUS NORMALISATION
   ----------------------------------------------------------------------
   Moyasar reports lowercase states ("paid", "failed", "authorized").
   The ledger vocabulary used by the admin and dashboard readers is
   uppercase, and a settled card payment is "CAPTURED".
   ====================================================================== */
const CAPTURED_STATES = new Set(['CAPTURED', 'PAID', 'PURCHASED', 'PURCHASE', 'SALE']);
// Settled states include refunded records so late/duplicate webhooks can never
// re-fulfill an order that has already been settled or refunded.
const SETTLED_STATES = new Set([...CAPTURED_STATES, 'REFUNDED', 'PARTIALLY_REFUNDED']);

function normalizeMoyasarStatus(rawStatus) {
  const raw = String(rawStatus || '').trim().toLowerCase();
  if (!raw) return 'PENDING';
  if (raw === 'paid') return 'CAPTURED';
  return raw.toUpperCase();
}

// ----------------------------------------------------------------------
// ROUTE: MOYASAR CHECKOUT (Secure Hosted Redirect with Zero-Trust Pricing & i18n)
// ----------------------------------------------------------------------
// ----------------------------------------------------------------------
// SINGLE-GATEWAY GUARDS
// ----------------------------------------------------------------------
function requireActiveGateway(expectedGateway) {
  return (req, res, next) => {
    const active = resolveActivePaymentGateway();
    if (active !== expectedGateway) {
      const isAr = (req.body && req.body.lang) === 'ar';
      return res.status(409).json({
        success: false,
        code: 'GATEWAY_INACTIVE',
        activeGateway: active,
        error: isAr
          ? 'هذه البوابة غير مفعّلة حالياً. يُسمح ببوابة دفع واحدة فقط على الموقع.'
          : 'This payment gateway is not active. Only one gateway is permitted on danahtravel.com (SNB ePay Clause 8-12).'
      });
    }
    return next();
  };
}

// Clause 8-12: N-Genius is permanently disabled so two gateways are never active.
function ngeniusDisabled(req, res) {
  return res.status(410).json({
    success: false,
    code: 'NGENIUS_DISABLED',
    error: 'N-Genius is disabled. SNB ePay single-gateway exclusivity (Clause 8-12) permits only one active payment gateway on danahtravel.com.'
  });
}

// ----------------------------------------------------------------------
// ROUTE: PUBLIC SAFE GATEWAY CONFIG (no secrets)
// ----------------------------------------------------------------------
router.get('/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const activeGateway = resolveActivePaymentGateway();
  return res.status(200).json({
    success: true,
    activeGateway,
    currency: 'SAR',
    supportedMethods: ['mada', 'visa', 'mastercard'],
    mcc: SNB_MCC,
    gatewayDisplayName: activeGateway === SNB_GATEWAY_ID ? 'SNB ePay' : 'Moyasar (SNB ePay PSP)',
    singleGateway: true,
    ngeniusEnabled: false,
    snbConfigured: !!getSnbConfig()
  });
});

router.post('/moyasar-charge', requireActiveGateway(MOYASAR_GATEWAY_ID), authenticate, async (req, res) => {
  try {
    const { cartId, collection, quantity = 1, description, successUrl, backUrl, lang = 'en' } = req.body;
    const isAr = lang === 'ar';
    const uid = req.user.uid;

    // STRICT RULE: Extract the secret from the runtime environment, never from config.
    const moyasarKey = getMoyasarSecretKey();
    if (!moyasarKey) {
      console.error('[Moyasar] MOYASAR_SECRET_KEY is not present in process.env.');
      return res.status(500).json(missingKeyError(isAr));
    }

    if (!cartId) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'معرف السلة مطلوب.' : 'cartId is required.'
      });
    }

    const targetCollection = collection || 'inventory';
    const parsedQty = parseInt(quantity, 10);
    if (isNaN(parsedQty) || parsedQty < 1 || parsedQty > 10) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'حد الكمية غير صالح.' : 'Invalid quantity limit.'
      });
    }

    const productRef = getDb().collection(targetCollection).doc(cartId);
    const productSnap = await productRef.get();

    if (!productSnap.exists) {
      return res.status(404).json({
        success: false,
        error: isAr ? `العنصر غير موجود في ${targetCollection}.` : `Item not found in ${targetCollection}.`
      });
    }
    const productData = productSnap.data();

    if (productData.status !== 'active') {
      return res.status(400).json({
        success: false,
        error: isAr ? 'العنصر لم يعد متاحاً.' : 'Item is no longer available.'
      });
    }

    const unitAmount = parseFloat(productData.pricing?.total_SAR || productData.price_SAR || 0);
    if (isNaN(unitAmount)) {
      return res.status(500).json({
        success: false,
        error: isAr ? 'خطأ في تكوين تسعير قاعدة البيانات.' : 'Database pricing configuration error.'
      });
    }
    const targetAmount = unitAmount * parsedQty;

    if (isNaN(targetAmount) || targetAmount <= 0) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'مبلغ الطلب غير صالح.' : 'Invalid order amount.'
      });
    }

    // Localized description using fetched product's localized title (title_ar / title)
    const productTitle = isAr
      ? (productData.title_ar || productData.title || cartId)
      : (productData.title || productData.title_ar || cartId);
    const defaultDesc = isAr
      ? `حجز: ${productTitle}`
      : `Booking: ${productTitle}`;
    const invoiceDescription = description || defaultDesc;

    // ARCHITECTURE SHIFT: Call the Invoices API instead of Payments API
    const response = await fetch(`${MOYASAR_API_BASE}/invoices`, {
      method: 'POST',
      headers: {
        'Authorization': moyasarAuthHeader(moyasarKey),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(targetAmount * 100), // 100 Halalas = 1.00 SAR
        currency: 'SAR',
        description: invoiceDescription,
        success_url: successUrl, // Where Moyasar sends them if payment succeeds
        back_url: backUrl        // Where Moyasar sends them if they cancel
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[Moyasar Gateway Error] ${response.status}:`, errorText);
      return res.status(502).json({
        success: false,
        error: isAr ? 'رفض ميسر إنشاء الفاتورة.' : 'Moyasar rejected invoice creation.'
      });
    }

    const invoiceData = await response.json();

    // Save payment record in Firestore ledger for reconciliation (2-year audit trail)
    const moyasarCustomer = normalizeCustomer(req.body && req.body.customer, req.user);
    const moyasarBookingRef = makeBookingRef();
    await getDb().collection('payments').doc(invoiceData.id).set({
      uid,
      gateway: MOYASAR_GATEWAY_ID,
      gatewayDisplayName: 'Moyasar (SNB ePay PSP)',
      mcc: SNB_MCC,
      orderId: invoiceData.id,
      bookingRef: moyasarBookingRef,
      cartId: cartId || null,
      sourceCollection: collection || 'inventory',
      status: 'PENDING',
      amount: targetAmount,
      amountHalalas: Math.round(targetAmount * 100),
      currency: 'SAR',
      quantity: parsedQty,
      customerName: moyasarCustomer.fullName,
      customerEmail: moyasarCustomer.email || req.user?.email || '',
      customerPhone: moyasarCustomer.phone,
      retentionYears: 2,
      createdAt: serverTs(),
      updatedAt: serverTs(),
      paymentUrl: invoiceData.url
    }, { merge: true });

    // invoiceData.url contains the secure hosted checkout page
    res.status(200).json({ success: true, paymentUrl: invoiceData.url, invoiceId: invoiceData.id, gateway: MOYASAR_GATEWAY_ID, orderId: invoiceData.id, bookingRef: moyasarBookingRef });
  } catch (error) {
    console.error('[Moyasar Flow Exception]', error.message);
    const isAr = req.body?.lang === 'ar';
    res.status(500).json({
      success: false,
      error: isAr ? 'فشل في بدء الدفع عبر ميسر.' : 'Failed to initialize Moyasar checkout.'
    });
  }
});

// ----------------------------------------------------------------------
// HELPER: FULFILL A SETTLED MOYASAR PAYMENT
// Creates the itinerary and awards Danah Points exactly once.
// ----------------------------------------------------------------------
async function fulfillPaidOrder(paymentDocRef, gatewayResponse, normalizedStatus, settlement = {}) {
  const db = getDb();

  await db.runTransaction(async (transaction) => {
    const liveSnap = await transaction.get(paymentDocRef);
    if (!liveSnap.exists) return;

    const paymentData = liveSnap.data() || {};
    const liveStatus = String(paymentData.status || '').toUpperCase();

    // Idempotency: another webhook/verification already settled or refunded this payment.
    if (SETTLED_STATES.has(liveStatus)) return;

    const isCaptured = CAPTURED_STATES.has(normalizedStatus);
    const itineraryRef = db.collection('Itineraries').doc();
    const bookingRef = paymentData.bookingRef || makeBookingRef();

    const paymentUpdate = {
      status: normalizedStatus,
      gatewayResponse,
      updatedAt: serverTs(),
      ...settlement
    };

    if (isCaptured) {
      paymentUpdate.bookingRef = bookingRef;
      paymentUpdate.itineraryId = itineraryRef.id;
      paymentUpdate.fulfillmentTimestamp = serverTs();
      paymentUpdate.fulfillmentStatus = 'ISSUED';
      paymentUpdate.fulfillmentSla = paymentData.fulfillmentSla || 'instant_to_24h';
      paymentUpdate.currency = paymentData.currency || 'SAR';
      paymentUpdate.gateway = paymentData.gateway || SNB_GATEWAY_ID;
    }

    transaction.update(paymentDocRef, paymentUpdate);

    if (!isCaptured) return;

    const sourceCollection = paymentData.sourceCollection || 'inventory';
    const cartId = paymentData.cartId;

    let itineraryPayload = {
      uid: paymentData.uid,
      paymentId: liveSnap.id,
      bookingRef,
      orderId: paymentData.orderId || liveSnap.id,
      paymentGateway: paymentData.gateway || '',
      customerName: paymentData.customerName || '',
      customerEmail: paymentData.customerEmail || '',
      customerPhone: paymentData.customerPhone || '',
      status: 'CONFIRMED',
      sourceCollection,
      createdAt: serverTs()
    };

    let itemData = null;
    if (cartId) {
      const itemSnap = await transaction.get(db.collection(sourceCollection).doc(cartId));
      if (itemSnap.exists) itemData = itemSnap.data();
    }

    if (itemData && sourceCollection === 'inventory') {
      itineraryPayload = {
        ...itineraryPayload,
        type: itemData.type,
        routeTitle: `${itemData.route?.origin || ''} → ${itemData.route?.destination || ''}`,
        airlineName: itemData.carrier?.airline || 'Danah Airline',
        airlineLogo: itemData.carrier?.logo || '/media/images/logos/danah-icon.png',
        flightNumber: itemData.carrier?.flightNumber || 'DA-836',
        cabinClass: 'Economy',
        destination: itemData.route?.destination || 'Various'
      };
    } else if (itemData) {
      const locationLabel = (typeof itemData.location === 'string')
        ? itemData.location
        : (itemData.location?.country || 'Various');
      itineraryPayload = {
        ...itineraryPayload,
        type: itemData.type || 'tour',
        routeTitle: itemData.title || 'Tour Package',
        airlineName: 'Danah Travel Partner',
        airlineLogo: '/media/images/logos/danah-icon.png',
        destination: locationLabel
      };
    } else {
      itineraryPayload.routeTitle = 'Booking Confirmed';
      itineraryPayload.airlineName = 'Danah Travel';
      itineraryPayload.airlineLogo = '/media/images/logos/danah-icon.png';
    }

    // 1. Itinerary / e-ticket / voucher issuance
    transaction.set(itineraryRef, itineraryPayload);

    // 2. Danah Points (floor of amount * 0.1)
    const amountSpent = parseFloat(paymentData.amount || 0);
    const pointsEarned = Math.floor(amountSpent * 0.1);

    if (pointsEarned > 0 && paymentData.uid) {
      const userRef = db.collection('users').doc(paymentData.uid);
      transaction.set(userRef, {
        danahPoints: admin.firestore.FieldValue.increment(pointsEarned),
        updatedAt: serverTs()
      }, { merge: true });

      transaction.set(db.collection('rewards_transactions').doc(), {
        uid: paymentData.uid,
        type: 'earned',
        points: pointsEarned,
        description: `Package Booking: ${liveSnap.id}`,
        icon: 'fa-plane',
        timestamp: serverTs()
      });
    }
  });
}

// ----------------------------------------------------------------------
// MOYASAR WEBHOOK (VERIFICATION + LEDGER SYNC + FULFILLMENT)
// ----------------------------------------------------------------------
router.post('/moyasar-webhook', async (req, res) => {
  try {
    const body = req.body || {};
    const expectedSecret = process.env.MOYASAR_WEBHOOK_SECRET;
    if (expectedSecret && body.secret_token !== expectedSecret) {
      return res.status(401).json({ ok: false, error: 'Invalid Moyasar secret_token' });
    }

    // Unwrap Moyasar event envelope (data holds the payment object)
    const eventData = body.data && typeof body.data === 'object' ? body.data : body;
    const paymentId = eventData.id;

    if (!paymentId || typeof paymentId !== 'string') {
      return res.status(400).json({ ok: false, error: 'Missing Moyasar payment ID' });
    }

    // Fetch authoritative payment state from Moyasar API
    const secretKey = process.env.MOYASAR_SECRET_KEY;
    const authHeader = 'Basic ' + Buffer.from(`${secretKey}:`).toString('base64');
    const verifyResp = await fetch(
      `https://api.moyasar.com/v1/payments/${encodeURIComponent(paymentId)}`,
      { headers: { Authorization: authHeader } }
    );

    if (!verifyResp.ok) {
      return res.status(502).json({ ok: false, error: 'Failed to verify payment with Moyasar' });
    }

    const verifyData = await verifyResp.json();
    const status = String(verifyData.status || '').toLowerCase();

    // 1. Direct lookup by payment ID (pay_...)
    let paymentSnap = null;
    if (/^[A-Za-z0-9_.\-]{1,128}$/.test(paymentId)) {
      const directDoc = await db.collection('payments').doc(paymentId).get();
      if (directDoc.exists) paymentSnap = directDoc;
    }

    // 2. Fallback lookup by parent invoice_id (inv_...) created in /moyasar-charge
    if (!paymentSnap && verifyData.invoice_id && /^[A-Za-z0-9_.\-]{1,128}$/.test(verifyData.invoice_id)) {
      const invoiceDoc = await db.collection('payments').doc(verifyData.invoice_id).get();
      if (invoiceDoc.exists) paymentSnap = invoiceDoc;
    }

    // 3. Fallback lookup by stored moyasarPaymentId (for subsequent refund/void webhooks)
    if (!paymentSnap) {
      const byPayId = await db
        .collection('payments')
        .where('moyasarPaymentId', '==', paymentId)
        .limit(1)
        .get();
      if (!byPayId.empty) paymentSnap = byPayId.docs[0];
    }

    if (!paymentSnap) {
      return res.status(404).json({ ok: false, error: 'Matching Moyasar payment record not found' });
    }

    const paymentData = paymentSnap.data() || {};
    const expectedHalalas = Number(paymentData.amountHalalas || 0);
    const verifiedHalalas = Number(verifyData.amount || 0);

    if (status === 'paid' || status === 'captured') {
      if (expectedHalalas > 0 && verifiedHalalas > 0 && verifiedHalalas !== expectedHalalas) {
        await paymentSnap.ref.set(
          {
            status: 'AMOUNT_MISMATCH',
            moyasarPaymentId: paymentId,
            verifiedHalalas,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          },
          { merge: true }
        );
        return res.status(400).json({ ok: false, error: 'Amount mismatch' });
      }

      await fulfillPaidOrder(paymentSnap.ref, {
        ...paymentData,
        gateway: 'moyasar',
        status: 'PAID',
        moyasarPaymentId: paymentId,
        moyasarInvoiceId: verifyData.invoice_id || paymentSnap.id
      });
    } else if (['failed', 'voided', 'refunded', 'expired'].includes(status)) {
      await paymentSnap.ref.set(
        {
          status: status.toUpperCase(),
          moyasarPaymentId: paymentId,
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    }

    return res.status(200).json({ ok: true, ref: paymentSnap.id, status });
  } catch (err) {
    console.error('[moyasar-webhook] error:', err);
    return res.status(500).json({ ok: false, error: 'Webhook processing failed' });
  }
});

/* ======================================================================
   N-GENIUS ARABIA (NETWORK INTERNATIONAL)
   ----------------------------------------------------------------------
   Second live gateway, running side-by-side with Moyasar. Every credential
   is read from the Cloud Run environment only (never Secret Manager
   bindings, never firebase-functions/params):

       NGENIUS_API_KEY    - outlet API key (Basic auth on the identity call)
       NGENIUS_OUTLET_ID  - outlet reference used in the order path
       NGENIUS_REALM      - identity realm, defaults to "NIARABIA"
       NGENIUS_BASE_URL   - API host, defaults to the production gateway
       NGENIUS_ENV        - "production" | "sandbox"; only used to pick a
                            default host when NGENIUS_BASE_URL is unset

   Flow: identity token -> PURCHASE order -> hosted payment page. The order
   is always priced from Firestore, never from the browser (zero-trust).
   ====================================================================== */
const NGENIUS_CONFIG_MISSING = 'NGENIUS_CONFIG_MISSING';
const NGENIUS_IDENTITY_CONTENT_TYPE = 'application/vnd.ni-identity.v1+json';
const NGENIUS_ORDER_CONTENT_TYPE = 'application/vnd.ni-payment.v2+json';

function getNgeniusConfig() {
  const apiKey = typeof process.env.NGENIUS_API_KEY === 'string' ? process.env.NGENIUS_API_KEY.trim() : '';
  const outletId = typeof process.env.NGENIUS_OUTLET_ID === 'string' ? process.env.NGENIUS_OUTLET_ID.trim() : '';
  if (!apiKey || !outletId) return null;

  const realm = (process.env.NGENIUS_REALM || '').trim() || 'NIARABIA';
  const env = (process.env.NGENIUS_ENV || '').trim().toLowerCase() || 'production';

  let baseUrl = (process.env.NGENIUS_BASE_URL || '').trim();
  if (!baseUrl) {
    baseUrl = (env === 'sandbox' || env === 'test' || env === 'uat')
      ? 'https://api-gateway.sandbox.ngenius-payments.com'
      : 'https://api-gateway.ngenius-payments.com';
  }

  return {
    apiKey,
    outletId,
    realm,
    env,
    baseUrl: baseUrl.replace(/\/+$/, '')
  };
}

function ngeniusConfigError(isAr) {
  return {
    success: false,
    code: NGENIUS_CONFIG_MISSING,
    error: isAr
      ? 'بوابة الدفع غير مهيأة على الخادم. يرجى التواصل مع الدعم.'
      : 'Payment gateway is not configured on the server. Please contact support.'
  };
}

async function ngeniusAccessToken(cfg) {
  const response = await fetch(`${cfg.baseUrl}/identity/auth/access-token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${cfg.apiKey}`,
      'Content-Type': NGENIUS_IDENTITY_CONTENT_TYPE,
      'Accept': NGENIUS_IDENTITY_CONTENT_TYPE
    },
    body: JSON.stringify({ realmName: cfg.realm })
  });

  const text = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(`N-Genius identity ${response.status}: ${text.slice(0, 300)}`);
  }

  let data = {};
  try { data = JSON.parse(text); } catch (_) {}
  if (!data || !data.access_token) {
    throw new Error('N-Genius identity response did not include access_token.');
  }
  return data.access_token;
}

async function ngeniusCreateOrder(cfg, token, orderPayload) {
  const response = await fetch(
    `${cfg.baseUrl}/transactions/outlets/${encodeURIComponent(cfg.outletId)}/orders`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': NGENIUS_ORDER_CONTENT_TYPE,
        'Accept': NGENIUS_ORDER_CONTENT_TYPE
      },
      body: JSON.stringify(orderPayload)
    }
  );

  const text = await response.text().catch(() => '');
  if (!response.ok) {
    throw new Error(`N-Genius order ${response.status}: ${text.slice(0, 300)}`);
  }

  try {
    return JSON.parse(text);
  } catch (_) {
    throw new Error('N-Genius order response was not valid JSON.');
  }
}

async function ngeniusFetchOrder(cfg, token, orderReference) {
  const response = await fetch(
    `${cfg.baseUrl}/transactions/outlets/${encodeURIComponent(cfg.outletId)}/orders/${encodeURIComponent(orderReference)}`,
    {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': NGENIUS_ORDER_CONTENT_TYPE
      }
    }
  );

  if (!response.ok) {
    throw new Error(`N-Genius order lookup ${response.status}`);
  }

  return response.json();
}

/* N-Genius uses its own state vocabulary. Collapse it onto the ledger
   vocabulary the admin and traveller portals already read. */
function normalizeNgeniusStatus(rawState) {
  const raw = String(rawState || '').trim().toUpperCase();
  if (!raw) return 'PENDING';
  if (['CAPTURED', 'PURCHASED', 'PAID', 'PURCHASE', 'SALE'].includes(raw)) return 'CAPTURED';
  if (['FAILED', 'DECLINED', 'REJECTED', 'VOIDED'].includes(raw)) return 'FAILED';
  if (['CANCELLED', 'CANCELED', 'EXPIRED', 'ABORTED'].includes(raw)) return 'CANCELLED';
  return 'PENDING';
}

/* The hosted page must always come back to /payment_status/ on our own site.
   The ledger id travels in `ref` so the status page can find the record even
   when the gateway appends its own reference. */
function ngeniusReturnUrl(candidate, isCancel, ledgerId) {
  let parsed = null;
  try {
    parsed = new URL(String(candidate || '').trim());
  } catch (_) {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  const params = isCancel
    ? '?gateway=ngenius&cancelled=1'
    : '?gateway=ngenius';
  return `${parsed.origin}/payment_status/${params}&ref=${encodeURIComponent(ledgerId)}`;
}

// ----------------------------------------------------------------------
// ROUTE: N-GENIUS CHECKOUT (PURCHASE order + Zero-Trust Pricing)
// ----------------------------------------------------------------------
router.post('/ngenius-charge', ngeniusDisabled, authenticate, async (req, res) => {
  const isAr = (req.body || {}).lang === 'ar';
  try {
    const { cartId, collection, quantity = 1, successUrl, backUrl } = req.body || {};
    const uid = req.user.uid;

    const cfg = getNgeniusConfig();
    if (!cfg) {
      console.error('[N-Genius] NGENIUS_API_KEY / NGENIUS_OUTLET_ID are not present in process.env.');
      return res.status(500).json(ngeniusConfigError(isAr));
    }

    if (!cartId) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'معرف السلة مطلوب.' : 'cartId is required.'
      });
    }

    const targetCollection = collection || 'inventory';
    const parsedQty = parseInt(quantity, 10);
    if (isNaN(parsedQty) || parsedQty < 1 || parsedQty > 10) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'حد الكمية غير صالح.' : 'Invalid quantity limit.'
      });
    }

    const productSnap = await getDb().collection(targetCollection).doc(cartId).get();
    if (!productSnap.exists) {
      return res.status(404).json({
        success: false,
        error: isAr ? `العنصر غير موجود في ${targetCollection}.` : `Item not found in ${targetCollection}.`
      });
    }

    const productData = productSnap.data();
    if (productData.status !== 'active') {
      return res.status(400).json({
        success: false,
        error: isAr ? 'العنصر لم يعد متاحاً.' : 'Item is no longer available.'
      });
    }

    const unitAmount = parseFloat(productData.pricing?.total_SAR || productData.price_SAR || 0);
    if (isNaN(unitAmount)) {
      return res.status(500).json({
        success: false,
        error: isAr ? 'خطأ في تكوين تسعير قاعدة البيانات.' : 'Database pricing configuration error.'
      });
    }

    const totalSar = unitAmount * parsedQty;
    if (isNaN(totalSar) || totalSar <= 0) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'مبلغ الطلب غير صالح.' : 'Invalid order amount.'
      });
    }

    const amountMinorUnits = Math.round(totalSar * 100);
    if (amountMinorUnits < 1) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'مبلغ الطلب غير صالح.' : 'Invalid order amount.'
      });
    }

    // The ledger id is generated here so the redirect URL and the Firestore
    // document share one identifier before the order exists at the gateway.
    const ledgerId = `NG-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const redirectUrl = ngeniusReturnUrl(successUrl, false, ledgerId);
    const cancelUrl = ngeniusReturnUrl(backUrl || successUrl, true, ledgerId);

    if (!redirectUrl) {
      return res.status(400).json({
        success: false,
        error: isAr ? 'رابط العودة غير صالح.' : 'Invalid return URL.'
      });
    }

    const token = await ngeniusAccessToken(cfg);

    const order = await ngeniusCreateOrder(cfg, token, {
      action: 'PURCHASE',
      amount: {
        currencyCode: 'SAR',
        value: amountMinorUnits // minor units, priced server-side
      },
      merchantOrderReference: ledgerId,
      merchantAttributes: {
        redirectUrl,
        cancelUrl: cancelUrl || redirectUrl
      }
    });

    const paymentUrl = order && order._links && order._links.payment
      ? order._links.payment.href
      : null;
    const orderReference = order ? order.reference : null;

    if (!paymentUrl || !orderReference) {
      throw new Error('N-Genius order response did not include a payment link or reference.');
    }

    await getDb().collection('payments').doc(ledgerId).set({
      uid,
      gateway: 'ngenius',
      gatewayEnvironment: cfg.env,
      cartId,
      sourceCollection: targetCollection,
      status: 'PENDING',
      amount: totalSar,
      currency: 'SAR',
      quantity: parsedQty,
      merchantOrderReference: ledgerId,
      ngeniusOrderReference: orderReference,
      gatewayRef: orderReference,
      reference: orderReference,
      createdAt: serverTs(),
      paymentUrl
    }, { merge: true });

    return res.status(200).json({
      success: true,
      gateway: 'ngenius',
      paymentUrl,
      reference: orderReference,
      ledgerId
    });
  } catch (error) {
    console.error('[N-Genius Flow Exception]', error.message);
    return res.status(500).json({
      success: false,
      error: isAr
        ? 'فشل في بدء الدفع عبر نيجينيوس العربية.'
        : 'Failed to initialize N-Genius checkout.'
    });
  }
});

// ----------------------------------------------------------------------
// N-GENIUS WEBHOOK (VERIFICATION + LEDGER SYNC + FULFILLMENT)
// The body is never trusted: the order is re-read from N-Genius and the
// ledger settles on the gateway's own state, exactly like Moyasar.
// ----------------------------------------------------------------------
router.post('/ngenius-webhook', ngeniusDisabled, async (req, res) => {
  try {
    // Optional shared-header validation if configured in N-Genius portal
    const expectedHeaderName = process.env.NGENIUS_WEBHOOK_HEADER_NAME;
    const expectedHeaderVal = process.env.NGENIUS_WEBHOOK_HEADER_VALUE;
    if (expectedHeaderName && expectedHeaderVal) {
      const incomingVal = req.get(expectedHeaderName);
      if (incomingVal !== expectedHeaderVal) {
        return res.status(401).json({ ok: false, error: 'Invalid webhook header' });
      }
    }

    const payload = req.body || {};
    const orderObj = payload.order && typeof payload.order === 'object' ? payload.order : {};
    const orderRef = orderObj.reference || payload.orderReference || payload.reference;
    const incomingMerchantRef = orderObj.merchantOrderReference || payload.merchantOrderReference;

    if (!orderRef || typeof orderRef !== 'string') {
      return res.status(400).json({ ok: false, error: 'Missing N-Genius order reference' });
    }

    // Re-fetch authoritative order state from N-Genius API (webhooks are unsigned)
    const verified = await ngeniusFetchOrder(orderRef);
    const embeddedPayments = Array.isArray(verified?._embedded?.payment)
      ? verified._embedded.payment
      : [];
    const primaryPayment = embeddedPayments[0] || {};

    const rawState = String(
      primaryPayment.state ||
      verified?.state ||
      payload.transaction?.state ||
      payload.event ||
      payload.eventName ||
      ''
    ).toUpperCase();

    const merchantRef = verified?.merchantOrderReference || incomingMerchantRef;

    // 1. Primary lookup by NG-<timestamp>-<uuid8> document ID
    let paymentSnap = null;
    if (merchantRef && /^[A-Za-z0-9_.\-]{1,128}$/.test(merchantRef)) {
      const directDoc = await db.collection('payments').doc(merchantRef).get();
      if (directDoc.exists) paymentSnap = directDoc;
    }

    // 2. Fallback lookup by stored N-Genius order reference
    if (!paymentSnap) {
      const querySnap = await db
        .collection('payments')
        .where('ngeniusOrderRef', '==', orderRef)
        .limit(1)
        .get();
      if (!querySnap.empty) paymentSnap = querySnap.docs[0];
    }

    if (!paymentSnap) {
      return res.status(404).json({ ok: false, error: 'Matching payment ledger record not found' });
    }

    const paymentData = paymentSnap.data() || {};
    const verifiedHalalas = Number(
      primaryPayment.amount?.value ?? verified?.amount?.value ?? 0
    );
    const expectedHalalas = Number(paymentData.amountHalalas || 0);

    // Normalize PURCHASED / CAPTURED states into CAPTURED
    if (rawState === 'CAPTURED' || rawState === 'PURCHASED') {
      if (expectedHalalas > 0 && verifiedHalalas > 0 && verifiedHalalas !== expectedHalalas) {
        await paymentSnap.ref.set(
          {
            status: 'AMOUNT_MISMATCH',
            ngeniusState: rawState,
            verifiedHalalas,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          },
          { merge: true }
        );
        return res.status(400).json({ ok: false, error: 'Amount mismatch' });
      }

      await fulfillPaidOrder(paymentSnap.ref, {
        ...paymentData,
        gateway: 'ngenius',
        status: 'CAPTURED',
        ngeniusOrderRef: orderRef,
        ngeniusTransactionId: primaryPayment._id || payload.transaction?.id || null,
        rawWebhookEvent: payload.event || payload.eventName || rawState
      });
    } else if (['FAILED', 'DECLINED', 'CANCELLED', 'VOIDED', 'EXPIRED'].includes(rawState)) {
      if (paymentData.status !== 'CAPTURED' && paymentData.status !== 'PAID') {
        await paymentSnap.ref.set(
          {
            status: rawState,
            ngeniusOrderRef: orderRef,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          },
          { merge: true }
        );
      }
    }

    // N-Genius requires a fast 200/201 response within 15s and does not retry
    return res.status(200).json({ ok: true, ref: paymentSnap.id, state: rawState });
  } catch (err) {
    console.error('[ngenius-webhook] error:', err);
    return res.status(500).json({ ok: false, error: 'Webhook processing failed' });
  }
});

// ----------------------------------------------------------------------
// ROUTE: SNB ePay MPGS — CREATE HOSTED CHECKOUT SESSION (INITIATE_CHECKOUT)
// SAR only, zero minimum for mada, no surcharges, 3DS2 mandated, SAQ-A:
// raw card data never touches our servers or DOM.
// ----------------------------------------------------------------------
router.post('/snb-session', authenticate, async (req, res) => {
  const isAr = (req.body && req.body.lang) === 'ar';
  try {
    if (resolveActivePaymentGateway() !== SNB_GATEWAY_ID) {
      return res.status(409).json({
        success: false,
        code: 'GATEWAY_INACTIVE',
        error: isAr
          ? 'بوابة البنك الأهلي السعودي غير مفعّلة حالياً.'
          : 'SNB ePay is not the active payment gateway.'
      });
    }

    const cfg = getSnbConfig();
    if (!cfg) {
      console.error('[SNB MPGS] SNB_MERCHANT_ID or SNB_API_PASSWORD is not configured.');
      return res.status(500).json(snbConfigMissingError(isAr));
    }

    const body = req.body || {};
    const { cartId, collection = 'inventory', quantity = 1, successUrl, backUrl } = body;
    const uid = req.user && req.user.uid;

    if (!uid) {
      return res.status(401).json({ success: false, error: isAr ? 'يجب تسجيل الدخول.' : 'Authentication required.' });
    }
    if (!cartId || !SAFE_DOC_ID.test(String(cartId))) {
      return res.status(400).json({ success: false, error: isAr ? 'معرف السلة غير صالح.' : 'Invalid cartId.' });
    }

    const targetCollection = String(collection || 'inventory');
    if (!ALLOWED_SOURCE_COLLECTIONS.has(targetCollection)) {
      return res.status(400).json({ success: false, error: isAr ? 'مجموعة غير مدعومة.' : 'Unsupported collection.' });
    }

    const parsedQty = parseInt(quantity, 10);
    if (isNaN(parsedQty) || parsedQty < 1 || parsedQty > 10) {
      return res.status(400).json({ success: false, error: isAr ? 'حد الكمية غير صالح.' : 'Invalid quantity limit.' });
    }

    const productSnap = await getDb().collection(targetCollection).doc(cartId).get();
    if (!productSnap.exists) {
      return res.status(404).json({
        success: false,
        error: isAr ? `العنصر غير موجود في ${targetCollection}.` : `Item not found in ${targetCollection}.`
      });
    }
    const productData = productSnap.data() || {};
    if (productData.status !== 'active') {
      return res.status(400).json({ success: false, error: isAr ? 'العنصر لم يعد متاحاً.' : 'Item is no longer available.' });
    }

    // Zero-trust pricing: total is always derived server-side from Firestore.
    const unitAmount = parseFloat(productData.pricing?.total_SAR ?? productData.price_SAR ?? 0);
    if (isNaN(unitAmount)) {
      return res.status(500).json({
        success: false,
        error: isAr ? 'خطأ في تكوين تسعير قاعدة البيانات.' : 'Database pricing configuration error.'
      });
    }

    // No minimum order amount on mada (Clause 8-1) and no gateway surcharges (Clauses 8-5, 8-24).
    const targetAmount = Math.round((unitAmount * parsedQty) * 100) / 100;
    if (isNaN(targetAmount) || targetAmount <= 0) {
      return res.status(400).json({ success: false, error: isAr ? 'مبلغ الطلب غير صالح.' : 'Invalid order amount.' });
    }

    const orderId = `SNB-${Date.now()}-${randomUUID().slice(0, 8)}`;
    const bookingRef = makeBookingRef();
    const customer = normalizeCustomer(body.customer, req.user);
    const returnUrl = buildSnbReturnUrl(successUrl, orderId, false);
    const cancelUrl = buildSnbReturnUrl(backUrl || successUrl, orderId, true);
    const productTitle = isAr
      ? (productData.titleAr || productData.title_ar || productData.title || cartId)
      : (productData.title || productData.titleAr || productData.title_ar || cartId);

    const mpgsBody = {
      apiOperation: 'INITIATE_CHECKOUT',
      order: {
        id: orderId,
        amount: targetAmount.toFixed(2),
        currency: 'SAR',
        reference: bookingRef,
        customer: {
          firstName: customer.firstName,
          lastName: customer.lastName,
          email: customer.email || undefined,
          mobilePhone: customer.phone || undefined,
          phone: customer.phone || undefined
        },
        billing: {
          address: {
            street1: customer.address.street1 || undefined,
            city: customer.address.city || undefined,
            state: customer.address.state || undefined,
            postcode: customer.address.postcode || undefined,
            country: customer.address.country || 'SA'
          }
        }
      },
      interaction: {
        operation: 'PURCHASE',
        merchant: { name: cfg.merchantName },
        returnUrl,
        cancelUrl
      },
      authentication: {
        channel: 'PAYER_BROWSER',
        acceptVersions: '3DS2'
      }
    };

    const mpgsResponse = await snbRequest(
      cfg,
      `/order/${encodeURIComponent(orderId)}/transaction`,
      'POST',
      mpgsBody
    );

    const sessionId = mpgsResponse?.session?.id || mpgsResponse?.sessionId || null;
    const successIndicator = mpgsResponse?.successIndicator || null;
    const paymentUrl = mpgsResponse?.checkoutUrl || mpgsResponse?.redirectUrl || mpgsResponse?.interaction?.redirect?.url || null;
    const result = String(mpgsResponse?.result || '').toUpperCase();

    if (result !== 'SUCCESS' || (!sessionId && !paymentUrl)) {
      console.error('[SNB MPGS] INITIATE_CHECKOUT rejected:', JSON.stringify(mpgsResponse).slice(0, 500));
      return res.status(502).json({
        success: false,
        code: 'SNB_SESSION_FAILED',
        error: isAr ? 'رفض البنك الأهلي السعودي إنشاء جلسة الدفع.' : 'SNB ePay rejected the checkout session.'
      });
    }

    await getDb().collection('payments').doc(orderId).set({
      uid,
      gateway: SNB_GATEWAY_ID,
      gatewayDisplayName: 'SNB ePay',
      mcc: SNB_MCC,
      orderId,
      bookingRef,
      cartId,
      sourceCollection: targetCollection,
      itemTitle: productTitle,
      status: 'PENDING',
      amount: targetAmount,
      amountHalalas: Math.round(targetAmount * 100),
      currency: 'SAR',
      quantity: parsedQty,
      customerName: customer.fullName,
      customerEmail: customer.email || req.user?.email || '',
      customerPhone: customer.phone,
      customerAddress: customer.address,
      successIndicator,
      sessionId,
      paymentUrl,
      threeDSecureRequired: true,
      threeDSecureChannel: 'PAYER_BROWSER',
      retentionYears: 2,
      createdAt: serverTs(),
      updatedAt: serverTs()
    }, { merge: true });

    return res.status(200).json({
      success: true,
      gateway: SNB_GATEWAY_ID,
      orderId,
      bookingRef,
      sessionId,
      paymentUrl,
      checkoutJsUrl: snbCheckoutJsUrl(cfg),
      currency: 'SAR',
      amount: targetAmount,
      supportedMethods: ['mada', 'visa', 'mastercard']
    });
  } catch (error) {
    console.error('[SNB Session Error]', error.message);
    const status = error.status && error.status >= 400 && error.status < 500 ? 502 : 500;
    return res.status(status).json({
      success: false,
      code: 'SNB_SESSION_ERROR',
      error: isAr
        ? 'تعذر بدء الدفع عبر البنك الأهلي السعودي. حاول مرة أخرى.'
        : 'Failed to initialize SNB ePay checkout. Please try again.'
    });
  }
});

// ----------------------------------------------------------------------
// ROUTE: SNB ePay MPGS — VERIFY PAYMENT (RETRIEVE_ORDER, never trust redirect alone)
// ----------------------------------------------------------------------
async function findSnbPaymentDoc(orderId) {
  const db = getDb();
  let snap = await db.collection('payments').doc(orderId).get();
  if (snap.exists) return snap;
  const q = await db.collection('payments').where('orderId', '==', orderId).limit(1).get();
  return q.empty ? null : q.docs[0];
}

router.post('/snb-verify', authenticate, async (req, res) => {
  const body = req.body || {};
  const isAr = body.lang === 'ar';
  try {
    const orderId = pickString(body.orderId, body.orderid);
    const resultIndicator = pickString(body.resultIndicator, body.resultIndicatorValue);
    if (!orderId || !SAFE_DOC_ID.test(orderId)) {
      return res.status(400).json({ success: false, error: isAr ? 'معرف الطلب غير صالح.' : 'Invalid orderId.' });
    }

    const cfg = getSnbConfig();
    if (!cfg) {
      return res.status(500).json(snbConfigMissingError(isAr));
    }

    const paymentSnap = await findSnbPaymentDoc(orderId);
    if (!paymentSnap) {
      return res.status(404).json({ success: false, error: isAr ? 'سجل الدفع غير موجود.' : 'Payment record not found.' });
    }
    const paymentData = paymentSnap.data() || {};

    if (paymentData.uid && paymentData.uid !== (req.user && req.user.uid) && req.user?.admin !== true) {
      return res.status(403).json({ success: false, error: isAr ? 'غير مصرح.' : 'Not authorized for this payment.' });
    }

    const gateway = String(paymentData.gateway || '').toLowerCase();
    if (gateway && gateway !== SNB_GATEWAY_ID) {
      return res.status(400).json({ success: false, code: 'GATEWAY_MISMATCH', error: isAr ? 'بوابة الدفع غير مطابقة.' : 'Payment gateway mismatch.' });
    }

    const liveStatus = String(paymentData.status || '').toUpperCase();
    if (SETTLED_STATES.has(liveStatus)) {
      return res.status(200).json({
        success: true,
        status: liveStatus,
        alreadySettled: true,
        orderId,
        bookingRef: paymentData.bookingRef || null,
        itineraryId: paymentData.itineraryId || null,
        authorizationCode: paymentData.authorizationCode || null,
        transactionId: paymentData.transactionId || null,
        cardScheme: paymentData.cardScheme || null,
        cardLast4: paymentData.cardLast4 || null,
        fulfillmentTimestamp: paymentData.fulfillmentTimestamp || null
      });
    }

    if (paymentData.successIndicator && resultIndicator && !safeEqual(resultIndicator, paymentData.successIndicator)) {
      return res.status(400).json({
        success: false,
        code: 'RESULT_INDICATOR_MISMATCH',
        error: isAr ? 'رمز نتيجة الدفع غير مطابق.' : 'Payment result indicator mismatch.'
      });
    }

    let retrieved;
    try {
      retrieved = await snbRequest(cfg, `/order/${encodeURIComponent(orderId)}`, 'GET');
    } catch (e) {
      console.error('[SNB Verify Retrieve Error]', e.message);
      return res.status(502).json({
        success: false,
        code: 'SNB_RETRIEVE_FAILED',
        error: isAr ? 'تعذر التحقق من الدفع لدى البنك الأهلي السعودي.' : 'Could not verify payment with SNB ePay.'
      });
    }

    const result = await settleSnbOrderFromRetrieved(paymentSnap, retrieved);

    if (result.success) {
      const after = (await paymentSnap.ref.get()).data() || {};
      return res.status(200).json({
        success: true,
        status: 'CAPTURED',
        orderId,
        bookingRef: after.bookingRef || null,
        itineraryId: after.itineraryId || null,
        authorizationCode: after.authorizationCode || null,
        transactionId: after.transactionId || null,
        cardScheme: after.cardScheme || null,
        cardLast4: after.cardLast4 || null,
        maskedCard: after.maskedCard || null,
        threeDSecureVerified: after.threeDSecureVerified === true,
        fulfillmentTimestamp: after.fulfillmentTimestamp || null
      });
    }

    if (result.code === 'SNB_3DS_UNVERIFIED') {
      return res.status(409).json({
        success: false,
        code: result.code,
        status: 'PENDING',
        orderId,
        error: isAr ? 'لم يتم تأكيد مصادقة 3-D Secure 2 بعد.' : '3-D Secure 2 authentication was not confirmed.'
      });
    }
    if (result.code === 'AMOUNT_MISMATCH' || result.code === 'CURRENCY_MISMATCH') {
      return res.status(400).json({
        success: false,
        code: result.code,
        orderId,
        error: isAr ? 'بيانات الدفع لا تطابق قيمة الطلب.' : 'Payment verification did not match the order amount or currency.'
      });
    }

    return res.status(200).json({
      success: false,
      code: result.code || 'SNB_NOT_SUCCESS',
      status: result.summary && ['FAILURE', 'FAILED'].includes(result.summary.result) ? 'FAILED' : 'PENDING',
      orderId,
      error: isAr ? 'لم يكتمل الدفع بعد.' : 'Payment is not confirmed yet.'
    });
  } catch (error) {
    console.error('[SNB Verify Error]', error.message);
    return res.status(500).json({
      success: false,
      code: 'SNB_VERIFY_ERROR',
      error: isAr ? 'فشل التحقق من الدفع.' : 'Payment verification failed.'
    });
  }
});

// ----------------------------------------------------------------------
// ROUTE: SNB ePay MPGS — REFUND (admin only, original card only, Clause 6-1)
// ----------------------------------------------------------------------
router.post('/snb-refund', authenticate, requireAdmin, async (req, res) => {
  const body = req.body || {};
  try {
    const orderId = pickString(body.orderId, body.orderid);
    if (!orderId || !SAFE_DOC_ID.test(orderId)) {
      return res.status(400).json({ success: false, error: 'Invalid orderId.' });
    }

    const cfg = getSnbConfig();
    if (!cfg) {
      return res.status(500).json(snbConfigMissingError(false));
    }

    const paymentSnap = await findSnbPaymentDoc(orderId);
    if (!paymentSnap) {
      return res.status(404).json({ success: false, error: 'Payment record not found.' });
    }
    const paymentData = paymentSnap.data() || {};

    if (String(paymentData.gateway || '').toLowerCase() !== SNB_GATEWAY_ID) {
      return res.status(400).json({ success: false, code: 'GATEWAY_MISMATCH', error: 'This payment was not processed through SNB ePay.' });
    }

    const status = String(paymentData.status || '').toUpperCase();
    if (status === 'REFUNDED') {
      return res.status(409).json({ success: false, code: 'ALREADY_REFUNDED', error: 'Payment is already fully refunded.' });
    }
    if (!CAPTURED_STATES.has(status) && status !== 'PARTIALLY_REFUNDED') {
      return res.status(400).json({ success: false, code: 'NOT_SETTLED', error: 'Only settled payments can be refunded.' });
    }

    const paidAmount = Math.round(Number(paymentData.amount || 0) * 100) / 100;
    const alreadyRefunded = Math.round(Number(paymentData.refundedAmount || 0) * 100) / 100;
    const remaining = Math.round((paidAmount - alreadyRefunded) * 100) / 100;

    let refundAmount;
    if (body.amount === undefined || body.amount === null || body.amount === '') {
      refundAmount = remaining;
    } else {
      refundAmount = Math.round(Number(body.amount) * 100) / 100;
    }

    if (!isFinite(refundAmount) || refundAmount <= 0) {
      return res.status(400).json({ success: false, error: 'Invalid refund amount.' });
    }
    if (refundAmount > remaining + 0.001) {
      return res.status(400).json({ success: false, code: 'EXCEEDS_REFUNDABLE', error: 'Refund amount exceeds the refundable balance.' });
    }

    let transactionId = pickString(paymentData.transactionId);
    if (!transactionId) {
      const retrieved = await snbRequest(cfg, `/order/${encodeURIComponent(orderId)}`, 'GET');
      const summary = summarizeSnbOrder(retrieved, paymentData);
      transactionId = pickString(summary.primaryPayment?.id, summary.order?.transactionId);
    }
    if (!transactionId) {
      return res.status(409).json({ success: false, code: 'MISSING_TRANSACTION_ID', error: 'Original SNB transaction ID is unavailable.' });
    }

    const refundResponse = await snbRequest(
      cfg,
      `/order/${encodeURIComponent(orderId)}/transaction/${encodeURIComponent(transactionId)}`,
      'POST',
      {
        apiOperation: 'REFUND',
        transaction: {
          amount: refundAmount.toFixed(2),
          currency: 'SAR'
        }
      }
    );

    const refundTx = refundResponse.transaction && typeof refundResponse.transaction === 'object'
      ? refundResponse.transaction
      : refundResponse;
    const refundResult = String(refundResponse.result || refundTx.result || '').toUpperCase();
    if (refundResult !== 'SUCCESS') {
      console.error('[SNB Refund Rejected]', JSON.stringify(refundResponse).slice(0, 400));
      return res.status(502).json({
        success: false,
        code: 'SNB_REFUND_FAILED',
        error: refundResponse?.error?.explanation || 'SNB ePay rejected the refund request.'
      });
    }

    const newRefunded = Math.round((alreadyRefunded + refundAmount) * 100) / 100;
    const fullyRefunded = newRefunded >= paidAmount - 0.001;
    const refundTransactionId = pickString(refundTx.id, refundTx.transactionId, refundResponse.id) || null;
    const refundAuthorizationCode = pickString(
      refundTx.authorizationCode,
      refundTx.acquirer?.authorizationCode,
      refundResponse.authorizationCode
    ) || null;

    await paymentSnap.ref.set({
      status: fullyRefunded ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      refundedAmount: newRefunded,
      refundMethod: SNB_GATEWAY_ID,
      refundedAt: serverTs(),
      lastRefundTransactionId: refundTransactionId,
      lastRefundAuthorizationCode: refundAuthorizationCode,
      refundHistory: admin.firestore.FieldValue.arrayUnion({
        amount: refundAmount,
        currency: 'SAR',
        reason: pickString(body.reason) || '',
        refundTransactionId,
        authorizationCode: refundAuthorizationCode,
        requestedBy: req.user?.uid || req.user?.email || 'admin',
        processedAt: new Date().toISOString()
      }),
      updatedAt: serverTs()
    }, { merge: true });

    return res.status(200).json({
      success: true,
      orderId,
      refundAmount,
      refundedTotal: newRefunded,
      status: fullyRefunded ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      refundTransactionId,
      authorizationCode: refundAuthorizationCode
    });
  } catch (error) {
    console.error('[SNB Refund Error]', error.message);
    return res.status(502).json({
      success: false,
      code: 'SNB_REFUND_ERROR',
      error: 'SNB ePay refund request failed.'
    });
  }
});

// ----------------------------------------------------------------------
// ROUTE: SNB ePay MPGS — WEBHOOK (X-Notification-Secret verified, idempotent)
// ----------------------------------------------------------------------
router.post('/snb-webhook', async (req, res) => {
  try {
    const expectedSecret = pickString(process.env.SNB_WEBHOOK_SECRET, process.env.SNB_NOTIFICATION_SECRET);
    if (!expectedSecret) {
      console.error('[SNB Webhook] SNB_WEBHOOK_SECRET is not configured.');
      return res.status(503).json({ ok: false, code: 'SNB_WEBHOOK_SECRET_MISSING', error: 'Webhook secret is not configured.' });
    }

    const incomingSecret = req.get('X-Notification-Secret') || req.get('x-notification-secret') || '';
    if (!safeEqual(incomingSecret, expectedSecret)) {
      return res.status(401).json({ ok: false, error: 'Invalid X-Notification-Secret.' });
    }

    const body = req.body || {};
    const orderId = pickString(
      body.order?.id,
      body.orderId,
      body.order?.orderId,
      body.request?.orderId,
      body.transaction?.orderId,
      body.notification?.orderId
    );
    if (!orderId || !SAFE_DOC_ID.test(orderId)) {
      return res.status(400).json({ ok: false, error: 'Missing or invalid SNB orderId.' });
    }

    const cfg = getSnbConfig();
    if (!cfg) {
      return res.status(500).json(snbConfigMissingError(false));
    }

    const paymentSnap = await findSnbPaymentDoc(orderId);
    if (!paymentSnap) {
      // Acknowledge unknown orders so the gateway does not retry indefinitely.
      return res.status(200).json({ ok: true, orderId, ignored: true });
    }

    let retrieved;
    try {
      retrieved = await snbRequest(cfg, `/order/${encodeURIComponent(orderId)}`, 'GET');
    } catch (e) {
      console.error('[SNB Webhook Retrieve Error]', e.message);
      return res.status(502).json({ ok: false, error: 'Could not retrieve order from SNB ePay.' });
    }

    const result = await settleSnbOrderFromRetrieved(paymentSnap, retrieved);
    await paymentSnap.ref.set({ lastWebhookAt: serverTs() }, { merge: true });

    return res.status(200).json({
      ok: true,
      orderId,
      settled: result.success,
      code: result.code || null
    });
  } catch (error) {
    console.error('[SNB Webhook Error]', error.message);
    return res.status(500).json({ ok: false, error: 'Webhook processing failed.' });
  }
});

module.exports = router;
