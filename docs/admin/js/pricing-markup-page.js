// pricing-markup-page.js – Markup rules + promo/coupon CRUD.
// Collection: pricing_rules  (kind: 'markup' | 'coupon')
import {
  collection, getDocs, query, orderBy, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'pricing_rules';

let db = null;
let rules = [];
let coupons = [];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const money = (n) => (window.formatSAR ? window.formatSAR(n) : `SAR ${Number(n || 0).toLocaleString()}`);

function initDb() {
  db = window.DanahFirebase?.db || null;
  return db;
}

function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function fmtDate(date) {
  return date ? date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
}

function badge(cls, text) {
  return `<span class="status-badge ${cls}">${esc(text)}</span>`;
}

// ---------- RENDER ----------
function renderRules() {
  const tbody = document.getElementById('markup-table-body');
  if (!tbody) return;

  const active = rules.filter((r) => r.active !== false);
  document.getElementById('pricing-kpi-rules').textContent = active.length;

  const avg = (channel) => {
    const list = active.filter((r) => r.channel === channel && Number.isFinite(r.markupPct));
    if (!list.length) return 0;
    return list.reduce((s, r) => s + r.markupPct, 0) / list.length;
  };
  document.getElementById('pricing-kpi-b2c').textContent = `${avg('B2C').toFixed(1)}%`;
  document.getElementById('pricing-kpi-b2b').textContent = `${avg('B2B').toFixed(1)}%`;
  document.getElementById('pricing-kpi-coupons').textContent =
    coupons.filter((c) => c.active !== false).length;

  if (!rules.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5" data-i18n="admin.pricing.emptyRules">No markup rules yet.</td></tr>';
    return;
  }

  tbody.innerHTML = rules.map((r) => `
    <tr>
      <td>${badge(r.channel === 'B2B' ? 'blue' : 'purple', r.channel)}</td>
      <td>${esc(r.category)}</td>
      <td><strong style="color:var(--text-h);">${Number(r.markupPct || 0).toFixed(2)}%</strong></td>
      <td style="font-size:.8rem;color:var(--text-muted);">${esc(r.note || '—')}</td>
      <td>${r.active === false ? badge('gray', 'inactive') : badge('good', 'active')}</td>
      <td>
        <div class="row-actions" style="opacity:1;">
          <button class="ra-btn view" data-rule-toggle="${esc(r.id)}" title="Toggle">
            <i class="fas fa-power-off"></i>
          </button>
          <button class="ra-btn delete" data-rule-delete="${esc(r.id)}" title="Delete">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </td>
    </tr>`).join('');
}

function renderCoupons() {
  const tbody = document.getElementById('coupon-table-body');
  if (!tbody) return;

  if (!coupons.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5" data-i18n="admin.pricing.emptyCoupons">No promo codes yet.</td></tr>';
    return;
  }

  tbody.innerHTML = coupons.map((c) => {
    const expiry = toDate(c.expiry);
    const expired = expiry && expiry.getTime() < Date.now();
    const discount = c.discountType === 'fixed'
      ? money(c.value)
      : `${Number(c.value || 0)}%`;
    const used = Number(c.usedCount || 0);
    const limit = Number(c.usageLimit || 0);

    return `
      <tr>
        <td><strong style="color:var(--text-h);letter-spacing:.5px;">${esc(c.code)}</strong></td>
        <td>${esc(discount)}</td>
        <td style="white-space:nowrap;">${fmtDate(expiry)}</td>
        <td>${limit > 0 ? `${used} / ${limit}` : `${used} / ∞`}</td>
        <td>${expired ? badge('danger', 'expired') : (c.active === false ? badge('gray', 'inactive') : badge('good', 'active'))}</td>
        <td>
          <div class="row-actions" style="opacity:1;">
            <button class="ra-btn view" data-coupon-toggle="${esc(c.id)}" title="Toggle">
              <i class="fas fa-power-off"></i>
            </button>
            <button class="ra-btn delete" data-coupon-delete="${esc(c.id)}" title="Delete">
              <i class="fas fa-trash"></i>
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

function renderAll() {
  renderRules();
  renderCoupons();
}

// ---------- LOAD ----------
async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('createdAt', 'desc')));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, COLLECTION));
    }

    rules = [];
    coupons = [];
    snap.forEach((d) => {
      const data = d.data();
      const row = {
        id: d.id,
        active: data.active !== false,
        createdAt: toDate(data.createdAt)
      };
      if (data.kind === 'coupon') {
        coupons.push({ ...row, ...data });
      } else {
        rules.push({ ...row, ...data, markupPct: Number(data.markupPct ?? data.value ?? 0) });
      }
    });
    renderAll();
  } catch (err) {
    console.error('[Pricing] load failed:', err);
    const tbody = document.getElementById('markup-table-body');
    if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5 text-danger">Could not load pricing rules.</td></tr>';
  }
}

// ---------- MUTATIONS ----------
async function createRule(event) {
  event.preventDefault();
  if (!db) return;

  const channel = document.getElementById('markup-channel').value;
  const category = document.getElementById('markup-category').value;
  const markupPct = Number(document.getElementById('markup-value').value);
  const note = document.getElementById('markup-note').value.trim();

  if (!Number.isFinite(markupPct) || markupPct < 0) {
    window.showToast?.('warn', 'Invalid markup', 'Enter a non-negative percentage.');
    return;
  }

  // One rule per channel + category; new values replace the previous rate.
  const existing = rules.find((r) => r.channel === channel && r.category === category);

  try {
    if (existing) {
      await updateDoc(doc(db, COLLECTION, existing.id), {
        markupPct, note, active: true, updatedAt: serverTimestamp()
      });
      window.showToast?.('success', 'Rule updated', `${channel} · ${category} → ${markupPct}%`);
    } else {
      await addDoc(collection(db, COLLECTION), {
        kind: 'markup',
        channel,
        category,
        markupPct,
        note,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      window.showToast?.('success', 'Rule created', `${channel} · ${category} → ${markupPct}%`);
    }
    event.target.reset();
    await load();
  } catch (err) {
    console.error('[Pricing] rule save failed:', err);
    window.showToast?.('error', 'Save failed', 'Could not write the markup rule.');
  }
}

async function createCoupon(event) {
  event.preventDefault();
  if (!db) return;

  const code = document.getElementById('coupon-code').value.trim().toUpperCase();
  const discountType = document.getElementById('coupon-type').value;
  const value = Number(document.getElementById('coupon-value').value);
  const expiryRaw = document.getElementById('coupon-expiry').value;
  const usageLimit = Number(document.getElementById('coupon-limit').value || 0);

  if (!code || !Number.isFinite(value) || value <= 0) {
    window.showToast?.('warn', 'Invalid coupon', 'A code and a positive value are required.');
    return;
  }
  if (discountType === 'percent' && value > 100) {
    window.showToast?.('warn', 'Invalid discount', 'Percentage discounts cannot exceed 100%.');
    return;
  }
  if (coupons.some((c) => String(c.code).toUpperCase() === code)) {
    window.showToast?.('warn', 'Duplicate code', `${code} already exists.`);
    return;
  }

  try {
    await addDoc(collection(db, COLLECTION), {
      kind: 'coupon',
      code,
      discountType,
      value,
      expiry: expiryRaw || null,
      usageLimit,
      usedCount: 0,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    event.target.reset();
    await load();
    window.showToast?.('success', 'Coupon created', `${code} is now redeemable.`);
  } catch (err) {
    console.error('[Pricing] coupon save failed:', err);
    window.showToast?.('error', 'Save failed', 'Could not create the promo code.');
  }
}

async function toggleRow(id, currentActive) {
  if (!db) return;
  try {
    await updateDoc(doc(db, COLLECTION, id), {
      active: !currentActive,
      updatedAt: serverTimestamp()
    });
    await load();
  } catch (err) {
    console.error('[Pricing] toggle failed:', err);
    window.showToast?.('error', 'Update failed', 'Could not change the rule state.');
  }
}

async function removeRow(id) {
  if (!db) return;
  try {
    await deleteDoc(doc(db, COLLECTION, id));
    await load();
    window.showToast?.('success', 'Deleted', 'Record removed from pricing rules.');
  } catch (err) {
    console.error('[Pricing] delete failed:', err);
    window.showToast?.('error', 'Delete failed', 'Could not remove the record.');
  }
}

// ---------- WIRING ----------
window.pricingShowPanel = function (btn, panel) {
  document.querySelectorAll('#pricing-tabs .t-tab').forEach((t) => t.classList.remove('on'));
  btn.classList.add('on');
  const markup = document.getElementById('panel-markup');
  const couponsPanel = document.getElementById('panel-coupons');
  if (markup) markup.style.display = panel === 'markup' ? '' : 'none';
  if (couponsPanel) couponsPanel.style.display = panel === 'coupons' ? '' : 'none';
};

function bootstrap() {
  const markupForm = document.getElementById('markup-form');
  if (markupForm) markupForm.addEventListener('submit', createRule);

  const couponForm = document.getElementById('coupon-form');
  if (couponForm) couponForm.addEventListener('submit', createCoupon);

  const refresh = document.getElementById('pricing-refresh');
  if (refresh) refresh.addEventListener('click', load);

  const markupBody = document.getElementById('markup-table-body');
  if (markupBody) {
    markupBody.addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-rule-toggle]');
      if (toggle) {
        const row = rules.find((r) => r.id === toggle.dataset.ruleToggle);
        if (row) toggleRow(row.id, row.active !== false);
        return;
      }
      const del = e.target.closest('[data-rule-delete]');
      if (del) removeRow(del.dataset.ruleDelete);
    });
  }

  const couponBody = document.getElementById('coupon-table-body');
  if (couponBody) {
    couponBody.addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-coupon-toggle]');
      if (toggle) {
        const row = coupons.find((c) => c.id === toggle.dataset.couponToggle);
        if (row) toggleRow(row.id, row.active !== false);
        return;
      }
      const del = e.target.closest('[data-coupon-delete]');
      if (del) removeRow(del.dataset.couponDelete);
    });
  }

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
}

window.danahOnPageReady(bootstrap);
