// umrah-groups-admin-page.js – KSA Umrah & Ziyarah group operations.
// Tracks departures, Nusuk permit counts, Makkah/Madinah hotel assignments and
// transport manifests for each group.
import {
  collection, getDocs, query, orderBy, addDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'umrah_groups';

let db = null;
let rows = [];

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

function normalize(id, data) {
  const pilgrims = Number(data.pilgrims ?? data.pilgrimCount ?? 0) || 0;
  const permits = Number(data.nusukPermits ?? data.permits ?? 0) || 0;
  return {
    id,
    name: data.groupName || data.name || 'Unnamed group',
    departure: toDate(data.departureDate || data.departure),
    pilgrims,
    permits,
    makkahHotel: data.makkahHotel || data.hotelMakkah || '—',
    madinahHotel: data.madinahHotel || data.hotelMadinah || '—',
    transport: data.transport || data.transportManifest || '—',
    // Pilgrims listed on the manifest, when present.
    manifest: Array.isArray(data.pilgrimsList)
      ? data.pilgrimsList
      : (Array.isArray(data.manifest) ? data.manifest : [])
  };
}

function setBody(html) {
  const tbody = document.getElementById('umrah-table-body');
  if (tbody) tbody.innerHTML = html;
}

function permitCell(row) {
  const pct = row.pilgrims > 0
    ? Math.min(100, Math.round((row.permits / row.pilgrims) * 100))
    : 0;
  const cls = pct >= 100 ? 'good' : (pct > 0 ? 'warn' : 'danger');
  return `
    <div style="min-width:120px;">
      <div style="font-size:.78rem;margin-bottom:4px;">
        ${row.permits} / ${row.pilgrims}
        <span class="status-badge ${cls}" style="margin-inline-start:6px;">${pct}%</span>
      </div>
      <div class="ps-bar-bg"><div class="ps-bar" style="width:${pct}%;background:var(--${cls === 'good' ? 'green' : cls === 'warn' ? 'amber' : 'red'});"></div></div>
    </div>`;
}

function render() {
  const totalPilgrims = rows.reduce((sum, r) => sum + r.pilgrims, 0);
  const totalPermits = rows.reduce((sum, r) => sum + r.permits, 0);

  document.getElementById('umrah-kpi-groups').textContent = rows.length;
  document.getElementById('umrah-kpi-pilgrims').textContent = totalPilgrims.toLocaleString();
  document.getElementById('umrah-kpi-issued').textContent = totalPermits.toLocaleString();
  document.getElementById('umrah-kpi-outstanding').textContent =
    Math.max(0, totalPilgrims - totalPermits).toLocaleString();

  if (!rows.length) {
    setBody('<tr><td colspan="8" class="text-center py-5" data-i18n="admin.umrah.empty">No Umrah group departures found.</td></tr>');
    return;
  }

  setBody(rows.map((row) => `
    <tr>
      <td><strong style="color:var(--text-h);">${esc(row.name)}</strong></td>
      <td style="white-space:nowrap;">${fmtDate(row.departure)}</td>
      <td>${row.pilgrims}</td>
      <td>${permitCell(row)}</td>
      <td>${esc(row.makkahHotel)}</td>
      <td>${esc(row.madinahHotel)}</td>
      <td style="font-size:.8rem;">${esc(row.transport)}</td>
      <td>
        <button class="ra-btn view" data-manifest="${esc(row.id)}" title="Manifest">
          <i class="fas fa-list"></i>
        </button>
      </td>
    </tr>`).join(''));
}

async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('departureDate', 'asc')));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, COLLECTION));
    }
    rows = [];
    snap.forEach((d) => rows.push(normalize(d.id, d.data())));
    render();
  } catch (err) {
    console.error('[Umrah] load failed:', err);
    setBody('<tr><td colspan="8" class="text-center py-5 text-danger">Could not load Umrah group departures.</td></tr>');
  }
}

function showManifest(id) {
  const group = rows.find((r) => r.id === id);
  if (!group) return;

  const host = document.getElementById('umrah-manifest-body');
  if (host) {
    if (!group.manifest.length) {
      host.innerHTML = `<div style="font-size:.85rem;color:var(--text-muted);">
        No pilgrim roster has been uploaded for <strong>${esc(group.name)}</strong> yet.
      </div>`;
    } else {
      host.innerHTML = `
        <table class="table-admin">
          <thead>
            <tr>
              <th>#</th>
              <th data-i18n="admin.umrah.pilgrims">Pilgrims</th>
              <th data-i18n="admin.visa.passport">Passport / ID</th>
              <th data-i18n="admin.umrah.transport">Transport</th>
            </tr>
          </thead>
          <tbody>
            ${group.manifest.map((p, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${esc(p.name || p.fullName || '—')}</td>
                <td>${esc(p.passport || p.passportNo || '—')}</td>
                <td>${esc(p.transport || p.bus || '—')}</td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }
  }

  const modalEl = document.getElementById('umrahManifestModal');
  if (modalEl && window.bootstrap) {
    window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}

async function saveGroup(event) {
  event.preventDefault();
  if (!db) return;

  const groupName = document.getElementById('umrah-group-name').value.trim();
  if (!groupName) return;

  try {
    await addDoc(collection(db, COLLECTION), {
      groupName,
      departureDate: document.getElementById('umrah-departure').value || null,
      returnDate: document.getElementById('umrah-return').value || null,
      pilgrims: Number(document.getElementById('umrah-pilgrims').value || 0),
      nusukPermits: Number(document.getElementById('umrah-permits').value || 0),
      makkahHotel: document.getElementById('umrah-makkah').value.trim(),
      madinahHotel: document.getElementById('umrah-madinah').value.trim(),
      transport: document.getElementById('umrah-transport').value.trim(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const modalEl = document.getElementById('umrahGroupModal');
    if (modalEl && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    }
    event.target.reset();
    await load();
    window.showToast?.('success', 'Departure created', `${groupName} added to the Umrah board.`);
  } catch (err) {
    console.error('[Umrah] create failed:', err);
    window.showToast?.('error', 'Save failed', 'Could not create the group departure.');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const refresh = document.getElementById('btn-refresh-umrah');
  if (refresh) refresh.addEventListener('click', load);

  const addBtn = document.getElementById('btn-add-group');
  if (addBtn) {
    addBtn.addEventListener('click', () => {
      const modalEl = document.getElementById('umrahGroupModal');
      if (modalEl && window.bootstrap) {
        window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
      }
    });
  }

  const form = document.getElementById('umrah-group-form');
  if (form) form.addEventListener('submit', saveGroup);

  const tbody = document.getElementById('umrah-table-body');
  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-manifest]');
      if (btn) showManifest(btn.dataset.manifest);
    });
  }

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
});
