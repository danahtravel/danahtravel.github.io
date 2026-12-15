// visa-vault-admin-page.js – Visa & document vault for the Danah admin compartment.
// Lists passport / national ID / visa submissions with expiry status, and lets a
// reviewer approve or reject each document.
import {
  collection, getDocs, query, orderBy, updateDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'visa_submissions';
const EXPIRING_DAYS = 30;

let db = null;
let rows = [];
let statusFilter = 'all';
let searchTerm = '';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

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

function expiryMeta(date) {
  if (!date) return { cls: 'gray', days: null };
  const days = Math.ceil((date.getTime() - Date.now()) / 86400000);
  if (days < 0) return { cls: 'danger', days };
  if (days <= EXPIRING_DAYS) return { cls: 'warn', days };
  return { cls: 'good', days };
}

function normalize(id, data) {
  return {
    id,
    traveler: data.travelerName || data.fullName || data.name || '—',
    passport: data.passportNo || data.passport || data.documentNo || '—',
    nationality: data.nationality || data.country || '—',
    visaType: data.visaType || data.documentType || '—',
    expiry: toDate(data.expiryDate || data.expiresAt || data.validUntil),
    status: String(data.status || 'pending').toLowerCase(),
    updatedAt: toDate(data.updatedAt || data.createdAt)
  };
}

function statusBadge(status) {
  const map = { pending: 'warn', approved: 'good', rejected: 'danger' };
  return `<span class="status-badge ${map[status] || 'gray'}">${esc(status)}</span>`;
}

function setBody(html) {
  const tbody = document.getElementById('visa-table-body');
  if (tbody) tbody.innerHTML = html;
}

function render() {
  const term = searchTerm.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (statusFilter !== 'all' && row.status !== statusFilter) return false;
    if (!term) return true;
    return [row.traveler, row.passport, row.nationality, row.visaType]
      .join(' ').toLowerCase().includes(term);
  });

  document.getElementById('visa-kpi-total').textContent = rows.length;
  document.getElementById('visa-kpi-pending').textContent =
    rows.filter((r) => r.status === 'pending').length;
  document.getElementById('visa-kpi-expiring').textContent =
    rows.filter((r) => {
      const meta = expiryMeta(r.expiry);
      return meta.days !== null && meta.days <= EXPIRING_DAYS;
    }).length;

  if (!filtered.length) {
    setBody('<tr><td colspan="7" class="text-center py-5" data-i18n="admin.visa.empty">No visa or document submissions found.</td></tr>');
    return;
  }

  setBody(filtered.map((row) => {
    const meta = expiryMeta(row.expiry);
    const expiryLabel = meta.days === null
      ? '—'
      : `${fmtDate(row.expiry)} <span class="status-badge ${meta.cls}" style="margin-inline-start:6px;">${
          meta.days < 0 ? `${Math.abs(meta.days)}d` : `${meta.days}d`
        }</span>`;

    return `
      <tr>
        <td><strong style="color:var(--text-h);">${esc(row.traveler)}</strong></td>
        <td>${esc(row.passport)}</td>
        <td>${esc(row.nationality)}</td>
        <td>${esc(row.visaType)}</td>
        <td style="white-space:nowrap;">${expiryLabel}</td>
        <td>${statusBadge(row.status)}</td>
        <td>
          <div class="row-actions" style="opacity:1;">
            <button class="ra-btn approve" data-action="approve" data-id="${esc(row.id)}" title="Approve">
              <i class="fas fa-check"></i>
            </button>
            <button class="ra-btn delete" data-action="reject" data-id="${esc(row.id)}" title="Reject">
              <i class="fas fa-xmark"></i>
            </button>
          </div>
        </td>
      </tr>`;
  }).join(''));
}

async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('createdAt', 'desc')));
    } catch (orderedErr) {
      // Documents without createdAt still need to render.
      snap = await getDocs(collection(db, COLLECTION));
    }
    rows = [];
    snap.forEach((d) => rows.push(normalize(d.id, d.data())));
    render();
  } catch (err) {
    console.error('[Visa Vault] load failed:', err);
    setBody('<tr><td colspan="7" class="text-center py-5 text-danger">Could not load visa documents. Check Firestore rules and connectivity.</td></tr>');
  }
}

async function review(id, status) {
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
    window.showToast?.('success', 'Document updated', `Marked as ${status}.`);
  } catch (err) {
    console.error('[Visa Vault] review failed:', err);
    window.showToast?.('error', 'Update failed', 'Could not write the review decision.');
  }
}

window.visaSetStatus = function (btn, status) {
  statusFilter = status;
  document.querySelectorAll('#visa-status-tabs .t-tab').forEach((t) => t.classList.remove('on'));
  btn.classList.add('on');
  render();
};

document.addEventListener('DOMContentLoaded', () => {
  const search = document.getElementById('visa-search');
  if (search) {
    search.addEventListener('input', () => {
      searchTerm = search.value;
      render();
    });
  }

  const refresh = document.getElementById('btn-refresh-visa');
  if (refresh) refresh.addEventListener('click', load);

  const tbody = document.getElementById('visa-table-body');
  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      review(btn.dataset.id, btn.dataset.action === 'approve' ? 'approved' : 'rejected');
    });
  }

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
});
