// itinerary-builder-page.js – Bespoke VIP / multi-leg quote builder.
// Collections: custom_quotes (write), reservation_requests (convert)
import {
  collection, getDocs, query, orderBy, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const QUOTES = 'custom_quotes';
const BOOKINGS = 'reservation_requests';
const VAT_RATE = 0.15;

let db = null;
let quotes = [];
let legSeq = 0;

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

// ---------- LEGS ----------
function legRow(leg = {}) {
  legSeq += 1;
  const id = `leg-${legSeq}`;

  const tr = document.createElement('tr');
  tr.dataset.legId = id;
  tr.innerHTML = `
    <td class="leg-index" style="font-weight:700;color:var(--text-muted);"></td>
    <td><input type="text" class="form-control form-control-sm leg-from" placeholder="RUH" value="${esc(leg.from || '')}" maxlength="8"></td>
    <td><input type="text" class="form-control form-control-sm leg-to" placeholder="DXB" value="${esc(leg.to || '')}" maxlength="8"></td>
    <td><input type="text" class="form-control form-control-sm leg-carrier" placeholder="SV 553" value="${esc(leg.carrier || '')}"></td>
    <td><input type="date" class="form-control form-control-sm leg-date" value="${esc(leg.date || '')}"></td>
    <td><input type="number" min="0" step="0.01" class="form-control form-control-sm leg-fare" placeholder="0" value="${leg.fare ?? ''}"></td>
    <td class="text-end">
      <button type="button" class="ra-btn delete" data-remove-leg title="Remove">
        <i class="fas fa-xmark"></i>
      </button>
    </td>`;
  return tr;
}

function renumberLegs() {
  const body = document.getElementById('itin-legs-body');
  if (!body) return;
  [...body.querySelectorAll('tr')].forEach((tr, i) => {
    const cell = tr.querySelector('.leg-index');
    if (cell) cell.textContent = String(i + 1);
  });
}

function addLeg(leg) {
  const body = document.getElementById('itin-legs-body');
  if (!body) return;
  body.appendChild(legRow(leg));
  renumberLegs();
  recalc();
}

function readLegs() {
  const body = document.getElementById('itin-legs-body');
  if (!body) return [];
  return [...body.querySelectorAll('tr')].map((tr) => ({
    from: tr.querySelector('.leg-from')?.value.trim().toUpperCase() || '',
    to: tr.querySelector('.leg-to')?.value.trim().toUpperCase() || '',
    carrier: tr.querySelector('.leg-carrier')?.value.trim() || '',
    date: tr.querySelector('.leg-date')?.value || '',
    fare: Number(tr.querySelector('.leg-fare')?.value || 0) || 0
  })).filter((l) => l.from || l.to || l.fare > 0);
}

// ---------- TOTALS ----------
function recalc() {
  const legs = readLegs();
  const pax = Math.max(1, Number(document.getElementById('itin-pax')?.value || 1));
  const markupPct = Math.max(0, Number(document.getElementById('itin-markup')?.value || 0));

  const perPax = legs.reduce((s, l) => s + l.fare, 0);
  const subtotal = perPax * pax;
  const markup = subtotal * (markupPct / 100);
  const net = subtotal + markup;
  const vat = net * VAT_RATE;
  const total = net + vat;

  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  set('itin-subtotal', money(subtotal));
  set('itin-markup-val', money(markup));
  set('itin-vat', money(vat));
  set('itin-total', money(total));

  return { legs, pax, markupPct, subtotal, markup, vat, total };
}

// ---------- RENDER ----------
function statusBadge(status) {
  const map = { draft: 'warn', converted: 'good', archived: 'gray' };
  return `<span class="status-badge ${map[status] || 'gray'}">${esc(status)}</span>`;
}

function render() {
  const tbody = document.getElementById('itin-quotes-body');
  if (!tbody) return;

  document.getElementById('itin-kpi-total').textContent = quotes.length;
  document.getElementById('itin-kpi-draft').textContent = quotes.filter((q) => q.status === 'draft').length;
  document.getElementById('itin-kpi-converted').textContent = quotes.filter((q) => q.status === 'converted').length;
  document.getElementById('itin-kpi-value').textContent =
    money(quotes.reduce((s, q) => s + q.total, 0));

  const countEl = document.getElementById('itin-row-count');
  if (countEl) countEl.textContent = String(quotes.length);

  if (!quotes.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5" data-i18n="admin.itinerary.empty">No saved quotes yet.</td></tr>';
    return;
  }

  tbody.innerHTML = quotes.map((q) => `
    <tr>
      <td>
        <strong style="color:var(--text-h);">${esc(q.clientName)}</strong>
        <div style="font-size:.75rem;color:var(--text-muted);">${esc(q.clientEmail || '—')}</div>
      </td>
      <td>${esc(q.tier)}</td>
      <td>${q.legs.length}</td>
      <td><strong>${money(q.total)}</strong></td>
      <td>${statusBadge(q.status)}</td>
      <td>
        <div class="row-actions" style="opacity:1;">
          <button class="ra-btn approve" data-convert="${esc(q.id)}" title="Convert to booking"
                  ${q.status === 'converted' ? 'disabled style="opacity:.4;cursor:not-allowed;"' : ''}>
            <i class="fas fa-arrow-right-long"></i>
          </button>
          <button class="ra-btn delete" data-delete-quote="${esc(q.id)}" title="Delete">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </td>
    </tr>`).join('');
}

// ---------- LOAD ----------
async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, QUOTES), orderBy('createdAt', 'desc')));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, QUOTES));
    }

    quotes = [];
    snap.forEach((d) => {
      const data = d.data();
      quotes.push({
        id: d.id,
        clientName: data.clientName || data.fullName || 'Unnamed client',
        clientEmail: data.clientEmail || data.email || '',
        tier: data.tier || 'bespoke',
        pax: Number(data.pax || 1),
        markupPct: Number(data.markupPct || 0),
        legs: Array.isArray(data.legs) ? data.legs : [],
        total: Number(data.total || data.amount || 0),
        status: String(data.status || 'draft').toLowerCase()
      });
    });
    render();
  } catch (err) {
    console.error('[Itinerary] load failed:', err);
    const tbody = document.getElementById('itin-quotes-body');
    if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5 text-danger">Could not load saved quotes.</td></tr>';
  }
}

// ---------- SAVE ----------
async function saveQuote(event) {
  event.preventDefault();
  if (!db) return;

  const clientName = document.getElementById('itin-client-name').value.trim();
  if (!clientName) {
    window.showToast?.('warn', 'Missing client', 'Enter a client name before saving.');
    return;
  }

  const totals = recalc();
  if (!totals.legs.length) {
    window.showToast?.('warn', 'No legs', 'Add at least one flight leg.');
    return;
  }

  try {
    await addDoc(collection(db, QUOTES), {
      clientName,
      clientEmail: document.getElementById('itin-client-email').value.trim(),
      tier: document.getElementById('itin-tier').value,
      pax: totals.pax,
      markupPct: totals.markupPct,
      legs: totals.legs,
      services: document.getElementById('itin-services').value.trim(),
      subtotal: totals.subtotal,
      markup: totals.markup,
      vat: totals.vat,
      total: totals.total,
      currency: 'SAR',
      status: 'draft',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    resetBuilder();
    await load();
    window.showToast?.('success', 'Quote saved', `${clientName} · ${money(totals.total)}`);
  } catch (err) {
    console.error('[Itinerary] save failed:', err);
    window.showToast?.('error', 'Save failed', 'Could not write the quote.');
  }
}

function resetBuilder() {
  const form = document.getElementById('itin-form');
  if (form) form.reset();
  const body = document.getElementById('itin-legs-body');
  if (body) body.innerHTML = '';
  legSeq = 0;
  addLeg({ from: 'RUH', to: '' });
  recalc();
}

// ---------- CONVERT ----------
async function convertQuote(id) {
  if (!db) return;
  const quote = quotes.find((q) => q.id === id);
  if (!quote) return;
  if (quote.status === 'converted') {
    window.showToast?.('warn', 'Already converted', 'This quote already has a booking request.');
    return;
  }

  const route = quote.legs.map((l) => `${l.from || '?'}→${l.to || '?'}`).join(' · ') || 'Bespoke itinerary';

  try {
    await addDoc(collection(db, BOOKINGS), {
      fullName: quote.clientName,
      email: quote.clientEmail,
      destination: route,
      routeTitle: route,
      type: 'package',
      tier: quote.tier,
      pax: quote.pax,
      amount: quote.total,
      currency: 'SAR',
      source: 'itinerary_builder',
      sourceQuoteId: quote.id,
      status: 'new',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await updateDoc(doc(db, QUOTES, id), {
      status: 'converted',
      convertedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await load();
    window.showToast?.('success', 'Converted to booking', `${quote.clientName} · ${money(quote.total)}`);
  } catch (err) {
    console.error('[Itinerary] convert failed:', err);
    window.showToast?.('error', 'Conversion failed', 'Could not create the booking request.');
  }
}

async function deleteQuote(id) {
  if (!db) return;
  try {
    await deleteDoc(doc(db, QUOTES, id));
    await load();
    window.showToast?.('success', 'Quote deleted', 'Removed from custom quotes.');
  } catch (err) {
    console.error('[Itinerary] delete failed:', err);
    window.showToast?.('error', 'Delete failed', 'Could not remove the quote.');
  }
}

function bootstrap() {
  const body = document.getElementById('itin-legs-body');
  if (body) {
    body.addEventListener('input', recalc);
    body.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-remove-leg]');
      if (!rm) return;
      const tr = rm.closest('tr');
      if (tr) tr.remove();
      renumberLegs();
      recalc();
    });
  }

  const addBtn = document.getElementById('itin-add-leg');
  if (addBtn) addBtn.addEventListener('click', () => addLeg({}));

  ['itin-pax', 'itin-markup'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', recalc);
  });

  const form = document.getElementById('itin-form');
  if (form) form.addEventListener('submit', saveQuote);

  const resetBtn = document.getElementById('itin-reset');
  if (resetBtn) resetBtn.addEventListener('click', resetBuilder);

  const newBtn = document.getElementById('itin-new');
  if (newBtn) newBtn.addEventListener('click', resetBuilder);

  const refresh = document.getElementById('itin-refresh');
  if (refresh) refresh.addEventListener('click', load);

  const tbody = document.getElementById('itin-quotes-body');
  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const conv = e.target.closest('[data-convert]');
      if (conv) { convertQuote(conv.dataset.convert); return; }
      const del = e.target.closest('[data-delete-quote]');
      if (del) deleteQuote(del.dataset.deleteQuote);
    });
  }

  addLeg({ from: 'RUH', to: '' });
  recalc();

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
}

if (typeof window.danahOnPageReady === 'function') {
  window.danahOnPageReady(bootstrap);
} else {
  document.addEventListener('DOMContentLoaded', bootstrap);
}
