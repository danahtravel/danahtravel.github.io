// refunds-disputes-page.js – Cancellation penalties, credit notes and the refund queue.
// Collection: refund_requests
import {
  collection, getDocs, query, orderBy, updateDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'refund_requests';
const VAT_RATE = 0.15;

// Cancellation tiers (days before departure -> penalty rate on the booking amount).
const TIERS = [
  { minDays: 30, rate: 0.10 },
  { minDays: 14, rate: 0.25 },
  { minDays: 7, rate: 0.50 },
  { minDays: 0, rate: 1.00 }
];

// Umrah packages carry a stricter schedule because Nusuk permits are non-refundable.
const UMRAH_TIERS = [
  { minDays: 30, rate: 0.25 },
  { minDays: 14, rate: 0.50 },
  { minDays: 7, rate: 0.75 },
  { minDays: 0, rate: 1.00 }
];

let db = null;
let rows = [];
let statusFilter = 'all';
let searchTerm = '';
let activeRefundId = null;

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

function penaltyFor(amount, days, serviceType) {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const safeDays = Math.max(0, Number(days) || 0);
  const table = serviceType === 'umrah' ? UMRAH_TIERS : TIERS;
  const tier = table.find((t) => safeDays >= t.minDays) || table[table.length - 1];

  const penalty = safeAmount * tier.rate;
  const vat = penalty * VAT_RATE;
  return {
    rate: tier.rate,
    penalty,
    vat,
    refundable: Math.max(0, safeAmount - penalty - vat)
  };
}

// ---------- CALCULATOR ----------
function runCalculator() {
  const amount = document.getElementById('calc-amount');
  const days = document.getElementById('calc-days');
  const type = document.getElementById('calc-type');
  if (!amount || !days) return;

  const result = penaltyFor(amount.value, days.value, type ? type.value : 'flight');

  document.getElementById('calc-pct').textContent = `${Math.round(result.rate * 100)}%`;
  document.getElementById('calc-penalty').textContent = money(result.penalty);
  document.getElementById('calc-vat').textContent = money(result.vat);
  document.getElementById('calc-refund').textContent = money(result.refundable);
}

// ---------- QUEUE ----------
function statusBadge(status) {
  const map = { pending: 'warn', approved: 'good', rejected: 'danger', disputed: 'danger', credited: 'blue' };
  return `<span class="status-badge ${map[status] || 'gray'}">${esc(status)}</span>`;
}

function render() {
  const tbody = document.getElementById('refund-table-body');
  if (!tbody) return;

  const term = searchTerm.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (!term) return true;
    return [r.client, r.bookingRef, r.reason].join(' ').toLowerCase().includes(term);
  });

  document.getElementById('refunds-kpi-pending').textContent =
    rows.filter((r) => r.status === 'pending').length;
  document.getElementById('refunds-kpi-amount').textContent =
    money(rows.filter((r) => r.status !== 'rejected').reduce((s, r) => s + r.amount, 0));
  document.getElementById('refunds-kpi-approved').textContent =
    rows.filter((r) => r.status === 'approved' || r.status === 'credited').length;
  document.getElementById('refunds-kpi-disputed').textContent =
    rows.filter((r) => r.status === 'disputed').length;

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5" data-i18n="admin.refunds.empty">No refund requests found.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((r) => `
    <tr>
      <td><strong style="color:var(--text-h);">${esc(r.client)}</strong></td>
      <td style="font-size:.82rem;">${esc(r.bookingRef)}</td>
      <td>${money(r.amount)}</td>
      <td style="font-size:.8rem;color:var(--text-muted);">${esc(r.reason || '—')}</td>
      <td>${statusBadge(r.status)}</td>
      <td>
        <div class="row-actions" style="opacity:1;">
          <button class="ra-btn approve" data-refund-approve="${esc(r.id)}" title="Approve">
            <i class="fas fa-check"></i>
          </button>
          <button class="ra-btn view" data-refund-credit="${esc(r.id)}" title="Credit note">
            <i class="fas fa-file-invoice"></i>
          </button>
          <button class="ra-btn delete" data-refund-reject="${esc(r.id)}" title="Reject">
            <i class="fas fa-xmark"></i>
          </button>
        </div>
      </td>
    </tr>`).join('');
}

async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('createdAt', 'desc')));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, COLLECTION));
    }

    rows = [];
    snap.forEach((d) => {
      const data = d.data();
      rows.push({
        id: d.id,
        client: data.clientName || data.fullName || data.email || '—',
        bookingRef: data.bookingRef || data.bookingId || d.id.slice(-6).toUpperCase(),
        amount: Number(data.amount ?? data.refundAmount ?? 0),
        reason: data.reason || data.cancellationReason || '',
        status: String(data.status || 'pending').toLowerCase()
      });
    });
    render();
  } catch (err) {
    console.error('[Refunds] load failed:', err);
    const tbody = document.getElementById('refund-table-body');
    if (tbody) tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5 text-danger">Could not load the refund queue.</td></tr>';
  }
}

async function setStatus(id, status) {
  if (!db) return;
  try {
    await updateDoc(doc(db, COLLECTION, id), {
      status,
      reviewedAt: serverTimestamp(),
      reviewedBy: window.DanahFirebase?.auth?.currentUser?.email || 'admin'
    });
    const row = rows.find((r) => r.id === id);
    if (row) row.status = status;
    render();
    window.showToast?.('success', 'Refund updated', `Marked as ${status}.`);
  } catch (err) {
    console.error('[Refunds] status update failed:', err);
    window.showToast?.('error', 'Update failed', 'Could not change the refund status.');
  }
}

function openCreditNote(id) {
  const row = rows.find((r) => r.id === id);
  if (!row) return;
  activeRefundId = id;

  const subject = document.getElementById('credit-note-subject');
  if (subject) subject.textContent = `${row.client} · ${row.bookingRef} · ${money(row.amount)}`;

  const amount = document.getElementById('credit-note-amount');
  if (amount) amount.value = row.amount.toFixed(2);

  const modalEl = document.getElementById('creditNoteModal');
  if (modalEl && window.bootstrap) {
    window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}

async function issueCreditNote() {
  if (!db || !activeRefundId) return;

  const amountEl = document.getElementById('credit-note-amount');
  const noteEl = document.getElementById('credit-note-note');
  const amount = Number(amountEl ? amountEl.value : 0);

  if (!Number.isFinite(amount) || amount <= 0) {
    window.showToast?.('warn', 'Invalid amount', 'Enter a positive credit amount.');
    return;
  }

  const note = noteEl ? noteEl.value.trim() : '';
  const creditNoteNo = `CN-${Date.now().toString(36).toUpperCase()}`;

  try {
    await updateDoc(doc(db, COLLECTION, activeRefundId), {
      status: 'credited',
      creditNoteNo,
      creditNoteAmount: amount,
      creditNoteText: note,
      creditedAt: serverTimestamp(),
      creditedBy: window.DanahFirebase?.auth?.currentUser?.email || 'admin'
    });

    const row = rows.find((r) => r.id === activeRefundId);
    if (row) row.status = 'credited';
    render();

    const modalEl = document.getElementById('creditNoteModal');
    if (modalEl && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    }
    window.showToast?.('success', 'Credit note issued', `${creditNoteNo} · ${money(amount)}`);
  } catch (err) {
    console.error('[Refunds] credit note failed:', err);
    window.showToast?.('error', 'Issuance failed', 'Could not write the credit note.');
  }
}

window.refundsSetStatus = function (btn, status) {
  statusFilter = status;
  document.querySelectorAll('#refund-tabs .t-tab').forEach((t) => t.classList.remove('on'));
  btn.classList.add('on');
  render();
};

function bootstrap() {
  const calcBtn = document.getElementById('calc-run');
  if (calcBtn) calcBtn.addEventListener('click', runCalculator);

  ['calc-amount', 'calc-days', 'calc-type'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', runCalculator);
  });

  const search = document.getElementById('refund-search');
  if (search) {
    search.addEventListener('input', () => {
      searchTerm = search.value;
      render();
    });
  }

  const refresh = document.getElementById('refunds-refresh');
  if (refresh) refresh.addEventListener('click', load);

  const issueBtn = document.getElementById('credit-note-issue');
  if (issueBtn) issueBtn.addEventListener('click', issueCreditNote);

  const tbody = document.getElementById('refund-table-body');
  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const approve = e.target.closest('[data-refund-approve]');
      if (approve) { setStatus(approve.dataset.refundApprove, 'approved'); return; }
      const credit = e.target.closest('[data-refund-credit]');
      if (credit) { openCreditNote(credit.dataset.refundCredit); return; }
      const reject = e.target.closest('[data-refund-reject]');
      if (reject) setStatus(reject.dataset.refundReject, 'rejected');
    });
  }

  runCalculator();

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
}

window.danahOnPageReady(bootstrap);
