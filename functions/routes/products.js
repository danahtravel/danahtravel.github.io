/* ============================================================
   functions/routes/products.js
   ------------------------------------------------------------
   Journeys / flight-deal catalog API.
     GET    /api/products            public — list active products
     GET    /api/products/:key       public — one active product (id or slug)
     POST   /api/products            admin  — create
     PUT    /api/products/:id        admin  — update (merge)
     DELETE /api/products/:id        admin  — delete

   Writes are admin-only (JWT + admin claim) and never touch the client.
   Because they run through the Admin SDK, your firestore.rules can keep
   products write-locked entirely:  allow read: if resource.data.status
   == 'active';  allow write: if false;
   ============================================================ */

const express = require('express');
const admin = require('firebase-admin');
const { authenticate, requireAdmin } = require('../middleware/rbac');

const router = express.Router();
const COL = 'products';

// THE FIX: Lazy-load Firestore and Server Timestamps. 
// This prevents background gRPC sockets from hanging the deployment parser.
const getDb = () => admin.firestore();
const serverTs = () => admin.firestore.FieldValue.serverTimestamp();

function slugify(s) {
  return String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function validate(body, { partial = false } = {}) {
  const errs = [];
  const has = (k) => body[k] !== undefined;
  if (!partial || has('type')) {
    if (!['journey', 'flight'].includes(body.type)) errs.push('type must be journey|flight');
  }
  if (!partial || has('status')) {
    if (!['active', 'draft', 'archived'].includes(body.status)) errs.push('status must be active|draft|archived');
  }
  if (!partial || has('title')) {
    if (!body.title || !body.title.en) errs.push('title.en is required');
  }
  if (body.type === 'journey' && (!partial || has('price'))) {
    if (!body.price || typeof body.price.amount !== 'number') errs.push('price.amount (number) is required for journeys');
  }
  return errs;
}

async function logAction(req, action, targetId, previousState, newState) {
  try {
    await getDb().collection('system_logs').add({
      actorUid: req.user ? req.user.uid : null,
      action,
      targetResource: `${COL}/${targetId}`,
      previousState: previousState || null,
      newState: newState || null,
      ipAddress: req.headers['x-forwarded-for'] || req.ip || null,
      timestamp: serverTs()
    });
  } catch (e) {
    console.error('[audit] failed to write system_logs:', e.message);
  }
}

/* ---- PUBLIC: list active products -------------------------- */
router.get('/', async (req, res, next) => {
  try {
    let q = getDb().collection(COL).where('status', '==', 'active');
    if (req.query.type) q = q.where('type', '==', req.query.type);
    if (req.query.featured === 'true') q = q.where('featured', '==', true);
    q = q.orderBy('sortWeight', 'asc').limit(Math.min(parseInt(req.query.max, 10) || 24, 50));
    const snap = await q.get();
    res.json({ success: true, data: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (e) { next(e); }
});

/* ---- PUBLIC: one active product by id or slug -------------- */
router.get('/:key', async (req, res, next) => {
  try {
    let doc = await getDb().collection(COL).doc(req.params.key).get();
    if (!doc.exists) {
      const snap = await getDb().collection(COL).where('slug', '==', req.params.key).limit(1).get();
      if (snap.empty) return res.status(404).json({ success: false, error: 'Product not found' });
      doc = snap.docs[0];
    }
    const data = { id: doc.id, ...doc.data() };
    if (data.status !== 'active') return res.status(404).json({ success: false, error: 'Product not found' });
    res.json({ success: true, data });
  } catch (e) { next(e); }
});

/* ---- ADMIN: create ---------------------------------------- */
router.post('/', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const errs = validate(req.body);
    if (errs.length) return res.status(400).json({ success: false, error: errs.join('; ') });
    const now = serverTs();
    const doc = {
      ...req.body,
      slug: req.body.slug || slugify(req.body.title && req.body.title.en),
      sortWeight: req.body.sortWeight != null ? req.body.sortWeight : 100,
      featured: !!req.body.featured,
      createdAt: now,
      updatedAt: now
    };
    const ref = await getDb().collection(COL).add(doc);
    await logAction(req, 'PRODUCT_CREATE', ref.id, null, { slug: doc.slug, type: doc.type });
    res.status(201).json({ success: true, id: ref.id });
  } catch (e) { next(e); }
});

/* ---- ADMIN: update (merge) -------------------------------- */
router.put('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const errs = validate(req.body, { partial: true });
    if (errs.length) return res.status(400).json({ success: false, error: errs.join('; ') });
    const ref = getDb().collection(COL).doc(req.params.id);
    const before = await ref.get();
    if (!before.exists) return res.status(404).json({ success: false, error: 'Product not found' });
    await ref.set({ ...req.body, updatedAt: serverTs() }, { merge: true });
    await logAction(req, 'PRODUCT_UPDATE', req.params.id, { status: before.data().status }, { status: req.body.status });
    res.json({ success: true });
  } catch (e) { next(e); }
});

/* ---- ADMIN: delete ---------------------------------------- */
router.delete('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const ref = getDb().collection(COL).doc(req.params.id);
    const before = await ref.get();
    if (!before.exists) return res.status(404).json({ success: false, error: 'Product not found' });
    await ref.delete();
    await logAction(req, 'PRODUCT_DELETE', req.params.id, before.data(), null);
    res.json({ success: true });
  } catch (e) { next(e); }
});

module.exports = router;