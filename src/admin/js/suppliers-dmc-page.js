// suppliers-dmc-page.js – Supplier & DMC pipeline for the Danah admin compartment.
// Tracks airlines, hotels and destination management companies through
// Requested -> Quoted -> Optioned -> Confirmed -> Paid.
import {
  collection, getDocs, query, orderBy, updateDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'suppliers';
const STAGES = ['requested', 'quoted', 'optioned', 'confirmed', 'paid'];

let db = null;
let rows = [];
let typeFilter = 'all';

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

function relTime(date) {
  if (!date) return '—';
  const mins = Math.floor((Date.now() - date.getTime()) / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function normalize(id, data) {
  const stage = String(data.stage || data.status || 'requested').toLowerCase();
  return {
    id,
    name: data.name || data.supplierName || 'Unnamed supplier',
    type: String(data.type || data.category || 'dmc').toLowerCase(),
    stage: STAGES.includes(stage) ? stage : 'requested',
    contact: data.contactEmail || data.email || data.contact || '—',
    amount: Number(data.amountSAR ?? data.amount ?? 0),
    updatedAt: toDate(data.updatedAt || data.createdAt)
  };
}

function stageBadge(stage) {
  const map = { requested: 'blue', quoted: 'blue', optioned: 'warn', confirmed: 'good', paid: 'good' };
  return `<span class="status-badge ${map[stage] || 'gray'}">${esc(stage)}</span>`;
}

function setBody(html) {
  const tbody = document.getElementById('suppliers-table-body');
  if (tbody) tbody.innerHTML = html;
}

function render() {
  const filtered = rows.filter((row) => typeFilter === 'all' || row.type === typeFilter);

  STAGES.forEach((stage) => {
    const el = document.getElementById(`sup-count-${stage}`);
    if (el) el.textContent = rows.filter((r) => r.stage === stage).length;
  });

  if (!filtered.length) {
    setBody('<tr><td colspan="6" class="text-center py-5" data-i18n="admin.suppliers.empty">No suppliers registered yet.</td></tr>');
    return;
  }

  setBody(filtered.map((row) => `
    <tr>
      <td><strong style="color:var(--text-h);">${esc(row.name)}</strong></td>
      <td>${esc(row.type)}</td>
      <td>${stageBadge(row.stage)}</td>
      <td style="font-size:.82rem;">${esc(row.contact)}</td>
      <td>SAR ${row.amount.toLocaleString()}</td>
      <td style="font-size:.78rem;color:var(--text-muted);">${relTime(row.updatedAt)}</td>
    </tr>`).join(''));
}

async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('updatedAt', 'desc')));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, COLLECTION));
    }
    rows = [];
    snap.forEach((d) => rows.push(normalize(d.id, d.data())));
    render();
  } catch (err) {
    console.error('[Suppliers] load failed:', err);
    setBody('<tr><td colspan="6" class="text-center py-5 text-danger">Could not load the supplier pipeline.</td></tr>');
  }
}

async function advanceStage(id, stage) {
  if (!db) return;
  try {
    await updateDoc(doc(db, COLLECTION, id), {
      stage,
      updatedAt: serverTimestamp()
    });
    const row = rows.find((r) => r.id === id);
    if (row) row.stage = stage;
    render();
    window.showToast?.('success', 'Stage updated', `Supplier moved to ${stage}.`);
  } catch (err) {
    console.error('[Suppliers] stage update failed:', err);
    window.showToast?.('error', 'Update failed', 'Could not change the supplier stage.');
  }
}

// Exposed for future stage-advance controls (e.g. drag/drop or a stage select).
window.supplierAdvanceStage = advanceStage;

document.addEventListener('DOMContentLoaded', () => {
  const typeSelect = document.getElementById('supplier-type-filter');
  if (typeSelect) {
    typeSelect.addEventListener('change', () => {
      typeFilter = typeSelect.value;
      render();
    });
  }

  const refresh = document.getElementById('btn-refresh-suppliers');
  if (refresh) refresh.addEventListener('click', load);

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
});
