// ==========================================
// HOTEL & MASTER PAYLOAD ADMIN CONTROLLER
// File: src/admin/js/hotel-reservation-admin.js
// ==========================================
import { 
  doc, getDoc, setDoc, collection, getDocs, addDoc, deleteDoc, serverTimestamp, GeoPoint 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db;

document.addEventListener('DOMContentLoaded', () => {
  if (window.DanahFirebase?.db) {
    db = window.DanahFirebase.db;
    initAdminPanel();
  } else {
    window.addEventListener('admin-auth-ready', () => {
      db = window.DanahFirebase.db;
      initAdminPanel();
    });
  }
});

function initAdminPanel() {
  if (!db) return;
  loadMasterPayload();
  loadHotelInventory();

  // 1. Master Payload Form Commit
  document.getElementById('master-payload-form')?.addEventListener('submit', async (e) => {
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

      window.showToast?.('success', 'Payload Committed', 'Master reservation configuration updated successfully.');
    } catch (err) {
      console.error('Master payload commit error:', err);
      window.showToast?.('error', 'Operation Failed', 'Could not write master configuration to Firestore.');
    }
  });

  // 2. Add New Hotel Form Commit
  document.getElementById('add-hotel-form')?.addEventListener('submit', async (e) => {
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

      window.showToast?.('success', 'Hotel Logged', `Successfully integrated ${name} into ${city} sector.`);
      
      // Close modal if bootstrap is available
      if (typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getInstance(document.getElementById('addHotelModal'))?.hide();
      }
      
      document.getElementById('add-hotel-form').reset();
      loadHotelInventory();
    } catch (err) {
      console.error('Hotel creation error:', err);
      window.showToast?.('error', 'Deployment Failed', 'Could not register hotel node.');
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

// Load Hotel Inventory into Admin Table
async function loadHotelInventory() {
  const tbody = document.getElementById('admin-hotel-table-body');
  const badge = document.getElementById('hotel-count-badge');
  if (!tbody) return;

  try {
    const snap = await getDocs(collection(db, 'hotels'));
    tbody.innerHTML = '';

    if (snap.empty) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted">No hotel nodes deployed in database.</td></tr>';
      if (badge) badge.textContent = '0 Hotels Tracked';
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
          <td><strong>${h.name}</strong></td>
          <td><span class="badge" style="background: var(--bg-hover); color: var(--text-h);">${h.city}</span></td>
          <td>${h.district || '—'}</td>
          <td class="text-primary fw-bold">${h.pricePerNight}</td>
          <td><code class="small">${lat}, ${lng}</code></td>
          <td><span class="status-badge ${h.active ? 'good' : 'danger'}" style="font-size: 0.75rem;">${h.active ? 'Active' : 'Offline'}</span></td>
          <td class="text-end">
            <button class="ra-btn delete" onclick="window.deleteHotelNode('${docSnap.id}')" title="Decommission Node" style="background: none; border: none; color: var(--red); cursor: pointer;">
              <i class="fas fa-trash-alt"></i>
            </button>
          </td>
        </tr>
      `;
    });

    if (badge) badge.textContent = `${count} Hotels Tracked`;
  } catch (err) {
    console.error('Hotel inventory load error:', err);
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-danger py-4">Telemetry offline. Could not load hotels.</td></tr>';
  }
}

// Decommission Hotel Node (Attached to window for inline onclick)
window.deleteHotelNode = async function(docId) {
  if (!confirm('Are you sure you want to decommission this hotel node?')) return;
  try {
    await deleteDoc(doc(db, 'hotels', docId));
    window.showToast?.('info', 'Node Decommissioned', 'Hotel record purged from database.');
    loadHotelInventory();
  } catch (err) {
    console.error('Deletion error:', err);
    window.showToast?.('error', 'Purge Failed', 'Could not delete hotel document.');
  }
};