// finance-margin-page.js – Reconciliation of client payments vs supplier payables + 15% KSA VAT.
// Reads: payments (incoming), suppliers (outgoing payables).
import {
  collection, getDocs, query, orderBy
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const VAT_RATE = 0.15;
const INCOMING_COLLECTION = 'payments';
const OUTGOING_COLLECTION = 'suppliers';

let db = null;
let ledger = [];
let incomingTotal = 0;
let outgoingTotal = 0;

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

function withinPeriod(date, days) {
  if (!days) return true;
  if (!date) return false;
  return Date.now() - date.getTime() <= days * 86400000;
}

async function readCollection(name, orderField) {
  try {
    const snap = await getDocs(query(collection(db, name), orderBy(orderField, 'desc')));
    const out = [];
    snap.forEach((d) => out.push({ id: d.id, ...d.data() }));
    return out;
  } catch (orderedErr) {
    // Documents without the ordering field still need to appear in the ledger.
    const snap = await getDocs(collection(db, name));
    const out = [];
    snap.forEach((d) => out.push({ id: d.id, ...d.data() }));
    return out;
  }
}

function buildLedger(payments, suppliers, days) {
  const buckets = new Map();

  const ensure = (ref) => {
    if (!buckets.has(ref)) {
      buckets.set(ref, { ref, incoming: 0, outgoing: 0, date: null });
    }
    return buckets.get(ref);
  };

  payments.forEach((p) => {
    const date = toDate(p.createdAt || p.paidAt || p.timestamp);
    if (!withinPeriod(date, days)) return;
    const ref = p.bookingRef || p.invoiceId || p.reference || `PAY-${p.id.slice(-6).toUpperCase()}`;
    const row = ensure(ref);
    row.incoming += Number(p.amount ?? p.total ?? 0) || 0;
    if (!row.date || (date && date > row.date)) row.date = date;
  });

  suppliers.forEach((s) => {
    const date = toDate(s.updatedAt || s.createdAt);
    if (!withinPeriod(date, days)) return;
    const ref = s.bookingRef || s.reference || s.name || `SUP-${s.id.slice(-6).toUpperCase()}`;
    const row = ensure(ref);
    row.outgoing += Number(s.amountSAR ?? s.amount ?? s.payable ?? 0) || 0;
    if (!row.date || (date && date > row.date)) row.date = date;
  });

  const rows = [...buckets.values()].map((r) => {
    const margin = r.incoming - r.outgoing;
    const vat = margin > 0 ? margin * VAT_RATE : 0;
    return { ...r, margin, vat, net: margin - vat };
  });

  rows.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
  return rows;
}

function render() {
  const tbody = document.getElementById('finance-table-body');
  const tfoot = document.getElementById('finance-table-foot');
  if (!tbody) return;

  incomingTotal = ledger.reduce((s, r) => s + r.incoming, 0);
  outgoingTotal = ledger.reduce((s, r) => s + r.outgoing, 0);
  const marginTotal = incomingTotal - outgoingTotal;
  const vatTotal = ledger.reduce((s, r) => s + r.vat, 0);
  const netTotal = marginTotal - vatTotal;
  const marginPct = incomingTotal > 0 ? (marginTotal / incomingTotal) * 100 : 0;

  document.getElementById('finance-kpi-incoming').textContent = money(incomingTotal);
  document.getElementById('finance-kpi-outgoing').textContent = money(outgoingTotal);
  document.getElementById('finance-kpi-margin').textContent = money(marginTotal);
  document.getElementById('finance-kpi-margin-pct').textContent =
    incomingTotal > 0 ? `${marginPct.toFixed(1)}% of receipts` : '—';
  document.getElementById('finance-kpi-vat').textContent = money(vatTotal);

  const countEl = document.getElementById('finance-row-count');
  if (countEl) countEl.textContent = `${ledger.length} rows`;

  if (!ledger.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5" data-i18n="admin.finance.empty">No reconciled rows for this period.</td></tr>';
    if (tfoot) tfoot.innerHTML = '';
    return;
  }

  tbody.innerHTML = ledger.map((r) => `
    <tr>
      <td><strong style="color:var(--text-h);">${esc(r.ref)}</strong></td>
      <td style="font-size:.78rem;color:var(--text-muted);">${r.date ? r.date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td>
      <td style="color:var(--green);">${money(r.incoming)}</td>
      <td style="color:var(--red);">${money(r.outgoing)}</td>
      <td><strong>${money(r.margin)}</strong></td>
      <td style="color:var(--amber);">${money(r.vat)}</td>
      <td>${money(r.net)}</td>
    </tr>`).join('');

  if (tfoot) {
    tfoot.innerHTML = `
      <tr style="border-top:2px solid var(--border);font-weight:700;">
        <td colspan="2" style="padding:14px 16px;color:var(--text-h);">TOTAL</td>
        <td style="padding:14px 16px;color:var(--green);">${money(incomingTotal)}</td>
        <td style="padding:14px 16px;color:var(--red);">${money(outgoingTotal)}</td>
        <td style="padding:14px 16px;">${money(marginTotal)}</td>
        <td style="padding:14px 16px;color:var(--amber);">${money(vatTotal)}</td>
        <td style="padding:14px 16px;">${money(netTotal)}</td>
      </tr>`;
  }
}

async function load() {
  if (!initDb()) return;

  const periodEl = document.getElementById('finance-period');
  const days = periodEl && periodEl.value !== 'all' ? Number(periodEl.value) : 0;

  try {
    const [payments, suppliers] = await Promise.all([
      readCollection(INCOMING_COLLECTION, 'createdAt'),
      readCollection(OUTGOING_COLLECTION, 'updatedAt')
    ]);
    ledger = buildLedger(payments, suppliers, days);
    render();
  } catch (err) {
    console.error('[Finance] ledger build failed:', err);
    const tbody = document.getElementById('finance-table-body');
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-danger">Could not build the reconciliation ledger.</td></tr>';
  }
}

function bootstrap() {
  const refresh = document.getElementById('finance-refresh');
  if (refresh) refresh.addEventListener('click', load);

  const period = document.getElementById('finance-period');
  if (period) period.addEventListener('change', load);

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
}

window.danahOnPageReady(bootstrap);
