// ==========================================
// HOTEL & MASTER PAYLOAD ADMIN CONTROLLER
// File: src/admin/js/hotel-reservation-admin.js
// ==========================================
import { 
  doc, getDoc, setDoc, collection, getDocs, addDoc, deleteDoc, serverTimestamp, GeoPoint 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db;

function T(key, fallback) {
  if (typeof window.danahT === 'function') return window.danahT(key, fallback);
  return fallback !== undefined ? fallback : key;
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function initHotelAdminPanel() {
  const masterForm = document.getElementById('master-payload-form');
  const addHotelForm = document.getElementById('add-hotel-form');
  if (!masterForm && !addHotelForm) return;

  db = window.DanahFirebase?.db;
  if (!db) {
    window.addEventListener('admin-auth-ready', initHotelAdminPanel, { once: true });
    return;
  }

  loadMasterPayload();
  loadHotelInventory();

  // 1. Master Payload Form Commit
  masterForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const destinations = document.getElementById('config-destinations').value.split(',').map(s => s.trim()).filter(Boolean);
      const packages = document.getElementById('config-packages').value.split(',').map(s => s.trim()).filter(Boolean);
      const budgets = document.getElementById('config-budgets').value.split(',').map(s => s.trim()).filter(Boolean);

      await setDoc(doc(db, 'system_configs', 'reservation_dropdowns'), {
        destinations,
        packages,
        budgets,
        updatedAt: serverTimestamp()
      }, { merge: true });

      window.showToast?.('success', T('admin.hotels.payloadCommitted', 'Payload Committed'), T('admin.hotels.payloadCommittedMsg', 'Master reservation configuration updated successfully.'));
    } catch (err) {
      console.error('Master payload commit error:', err);
      window.showToast?.('error', T('admin.hotels.operationFailed', 'Operation Failed'), T('admin.hotels.payloadFailedMsg', 'Could not write master configuration to Firestore.'));
    }
  });

  // 2. Add New Hotel Form Commit
  addHotelForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const name = document.getElementById('hotel-name').value.trim();
      const city = document.getElementById('hotel-city').value;
      const district = document.getElementById('hotel-district').value.trim();
      const pricePerNight = document.getElementById('hotel-price').value.trim();
      const rating = document.getElementById('hotel-rating').value.trim();
      const lat = parseFloat(document.getElementById('hotel-lat').value);
      const lng = parseFloat(document.getElementById('hotel-lng').value);

      await addDoc(collection(db, 'hotels'), {
        name,
        city,
        district,
        pricePerNight,
        rating,
        active: true,
        coordinates: new GeoPoint(lat, lng),
        createdAt: serverTimestamp()
      });

      window.showToast?.(
        'success',
        T('admin.hotels.hotelLogged', 'Hotel Logged'),
        T('admin.hotels.hotelLoggedMsg', 'Successfully integrated {name} into {city} sector.')
          .replace('{name}', name).replace('{city}', city)
      );
      
      // Close modal if bootstrap is available
      if (typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getInstance(document.getElementById('addHotelModal'))?.hide();
      }
      
      addHotelForm.reset();
      loadHotelInventory();
    } catch (err) {
      console.error('Hotel creation error:', err);
      window.showToast?.('error', T('admin.hotels.hotelFailed', 'Deployment Failed'), T('admin.hotels.hotelFailedMsg', 'Could not register hotel node.'));
    }
  });
}

// Load Master Configuration Payload into Form Inputs
async function loadMasterPayload() {
  try {
    const snap = await getDoc(doc(db, 'system_configs', 'reservation_dropdowns'));
    if (snap.exists()) {
      const data = snap.data();
      if (data.destinations) document.getElementById('config-destinations').value = data.destinations.join(', ');
      if (data.packages) document.getElementById('config-packages').value = data.packages.join(', ');
      if (data.budgets) document.getElementById('config-budgets').value = data.budgets.join(', ');
    }
  } catch (err) {
    console.warn('Could not fetch master configuration payload:', err);
  }
}

function hotelCountLabel(count) {
  return T('admin.hotels.countBadge', '{count} Hotels Tracked').replace('{count}', String(count));
}

// Load Hotel Inventory into Admin Table
async function loadHotelInventory() {
  const tbody = document.getElementById('admin-hotel-table-body');
  const badge = document.getElementById('hotel-count-badge');
  if (!tbody) return;
  if (!db) db = window.DanahFirebase?.db;
  if (!db) return;

  try {
    const snap = await getDocs(collection(db, 'hotels'));
    tbody.innerHTML = '';

    if (snap.empty) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-muted">${esc(T('admin.hotels.empty', 'No hotel nodes deployed in database.'))}</td></tr>`;
      if (badge) badge.textContent = hotelCountLabel(0);
      return;
    }

    let count = 0;
    snap.forEach(docSnap => {
      count++;
      const h = docSnap.data();
      const lat = h.coordinates?.latitude || 'N/A';
      const lng = h.coordinates?.longitude || 'N/A';

      tbody.innerHTML += `
        <tr>
          <td><strong>${esc(h.name)}</strong></td>
          <td><span class="badge" style="background: var(--bg-hover); color: var(--text-h);">${esc(h.city)}</span></td>
          <td>${esc(h.district || '—')}</td>
          <td class="text-primary fw-bold">${esc(h.pricePerNight)}</td>
          <td><code class="small">${esc(lat)}, ${esc(lng)}</code></td>
          <td><span class="status-badge ${h.active ? 'good' : 'danger'}" style="font-size: 0.75rem;">${esc(h.active ? T('admin.status.active', 'Active') : T('admin.hotels.offline', 'Offline'))}</span></td>
          <td class="text-end">
            <button class="ra-btn delete" onclick="window.deleteHotelNode('${esc(docSnap.id)}')" title="${esc(T('admin.hotels.deleteTitle', 'Decommission Node'))}" aria-label="${esc(T('admin.hotels.deleteTitle', 'Decommission Node'))}" style="background: none; border: none; color: var(--red); cursor: pointer;">
              <i class="fas fa-trash-alt"></i>
            </button>
          </td>
        </tr>
      `;
    });

    if (badge) badge.textContent = hotelCountLabel(count);
  } catch (err) {
    console.error('Hotel inventory load error:', err);
    tbody.innerHTML = `<tr><td colspan="7" class="text-center text-danger py-4">${esc(T('admin.hotels.error', 'Telemetry offline. Could not load hotels.'))}</td></tr>`;
  }
}

// Decommission Hotel Node (Attached to window for inline onclick)
window.deleteHotelNode = async function(docId) {
  if (!confirm(T('admin.hotels.deleteConfirm', 'Are you sure you want to decommission this hotel node?'))) return;
  try {
    await deleteDoc(doc(db, 'hotels', docId));
    window.showToast?.('info', T('admin.hotels.nodeDecommissioned', 'Node Decommissioned'), T('admin.hotels.nodeDecommissionedMsg', 'Hotel record purged from database.'));
    loadHotelInventory();
  } catch (err) {
    console.error('Deletion error:', err);
    window.showToast?.('error', T('admin.hotels.purgeFailed', 'Purge Failed'), T('admin.hotels.purgeFailedMsg', 'Could not delete hotel document.'));
  }
};

if (typeof window.danahOnPageReady === 'function') {
  window.danahOnPageReady(initHotelAdminPanel);
} else {
  document.addEventListener('DOMContentLoaded', initHotelAdminPanel);
}

document.addEventListener('danah-lang-change', () => {
  if (document.getElementById('admin-hotel-table-body')) loadHotelInventory();
});
