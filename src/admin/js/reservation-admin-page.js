import { collection, getDocs, updateDoc, doc, query, orderBy } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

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

function initFirebaseRef() {
    if (window.DanahFirebase && window.DanahFirebase.db) {
        db = window.DanahFirebase.db;
    }
}
let currentReservations = []; // Store locally for the modal

const FIELD_LABELS = {
    fullName: ['admin.reservations.field.fullName', 'Full Name'],
    name: ['admin.reservations.field.name', 'Name'],
    clientName: ['admin.reservations.field.clientName', 'Client Name'],
    phone: ['admin.reservations.field.phone', 'Phone'],
    email: ['admin.reservations.field.email', 'Email'],
    destination: ['admin.reservations.field.destination', 'Destination'],
    travelDate: ['admin.reservations.field.travelDate', 'Travel Date'],
    packageType: ['admin.reservations.field.packageType', 'Package Type'],
    budget: ['admin.reservations.field.budget', 'Budget'],
    travellers: ['admin.reservations.field.travellers', 'Travellers'],
    notes: ['admin.reservations.field.notes', 'Notes'],
    urgency: ['admin.reservations.field.urgency', 'Urgency'],
    loc: ['admin.reservations.field.loc', 'Location'],
    doc: ['admin.reservations.field.doc', 'Document']
};

function fieldLabel(key) {
    if (FIELD_LABELS[key]) return T(FIELD_LABELS[key][0], FIELD_LABELS[key][1]);
    return key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
}

function statusText(status) {
    const s = String(status || 'new');
    return T('admin.status.' + s.toLowerCase(), s);
}

async function loadReservations() {
  initFirebaseRef();
  const tbody = document.getElementById('reservations-tbody');
  if (!tbody || !db) return;
  try {
    // Best practice: Order by newest first
    const snap = await getDocs(query(collection(db, "reservation_requests"), orderBy("createdAt", "desc")));
    currentReservations = [];
    let newCount = 0;

    snap.forEach(d => {
      const data = { id: d.id, ...d.data() };
      currentReservations.push(data);
      if(data.status === 'new' || !data.status) newCount++;
    });

    // Update Quick Stats
    const totalEl = document.getElementById('stat-total');
    const newEl = document.getElementById('stat-new');
    if (totalEl) totalEl.textContent = currentReservations.length;
    if (newEl) newEl.textContent = newCount;

    if (currentReservations.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-5">${esc(T('admin.reservations.empty', 'No reservations found.'))}</td></tr>`;
      return;
    }

    tbody.innerHTML = currentReservations.map(r => {
      // Dynamic fallbacks to support BOTH Danah Travel and Al-Khat data models
      const name = r.fullName || r.name || r.clientName || '—';
      const contact = r.email || r.phone || '—';
      const target = r.destination || r.loc || r.doc || '—'; // Supports travel destination OR Al-Khat document/location
      const dateUrgency = r.travelDate || r.urgency || r.date || '—';
      const status = r.status || 'new';
      
      return `
        <tr>
          <td class="fw-bold">${esc(name)}</td>
          <td>${esc(contact)}</td>
          <td>${esc(target)}</td>
          <td>${esc(dateUrgency)}</td>
          <td><span class="status-badge ${status === 'new' ? 'warn' : 'good'}">${esc(statusText(status))}</span></td>
          <td class="row-actions">
            <button class="ra-btn view btn-view-details" data-id="${esc(r.id)}" title="${esc(T('admin.reservations.viewDetails', 'View Full Details'))}" aria-label="${esc(T('admin.reservations.viewDetails', 'View Full Details'))}"><i class="fas fa-eye"></i></button>
            ${status === 'new' ? `<button class="ra-btn view btn-mark-contact" data-id="${esc(r.id)}" title="${esc(T('admin.reservations.markContacted', 'Mark Contacted'))}" aria-label="${esc(T('admin.reservations.markContacted', 'Mark Contacted'))}" style="background:#dcfce7; color:#166534;"><i class="fas fa-check"></i></button>` : ''}
          </td>
        </tr>`;
    }).join('');

    bindReservationActions();
  } catch (err) {
    console.error(err);
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger">${esc(T('admin.reservations.error', 'Failed to load data.'))}</td></tr>`;
  }
}

function bindReservationActions() {
  // Quick Mark Contacted Action
  document.querySelectorAll('.btn-mark-contact').forEach(b => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const btn = e.currentTarget;
    if (btn.disabled) return; // Prevention
    
    btn.disabled = true; 
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
    
    try {
        await updateDoc(doc(db, "reservation_requests", btn.dataset.id), { status: 'contacted' });
        loadReservations();
    } catch (err) {
        btn.disabled = false;
        console.error(err);
    }
}));

  // Open Deep View Modal Action
  document.querySelectorAll('.btn-view-details').forEach(b => b.addEventListener('click', (e) => {
	initFirebaseRef();
    const id = e.currentTarget.dataset.id;
    const reqData = currentReservations.find(r => r.id === id);
    if(reqData) openDetailsModal(reqData);
  }));
}

function openDetailsModal(data) {
  const container = document.getElementById('modal-dynamic-content');
  const priceDisplay = document.getElementById('modal-price-display');
  const markBtn = document.getElementById('btn-modal-mark');
  
  container.innerHTML = '';
  priceDisplay.textContent = data.price || data.total || '';

  // Configure Mark Processed button state
  markBtn.onclick = async () => {
	initFirebaseRef();
    markBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${esc(T('admin.reservations.processing', 'Processing...'))}`;
    await updateDoc(doc(db, "reservation_requests", data.id), { status: 'contacted' });
    bootstrap.Modal.getInstance(document.getElementById('reservationModal')).hide();
    loadReservations();
  };
  markBtn.style.display = (data.status === 'new' || !data.status) ? 'block' : 'none';

  // Dynamically generate UI cards for every piece of data in the payload
  // Ignores internal keys like 'id', 'status', 'createdAt'
  Object.entries(data).forEach(([key, value]) => {
    if (['id', 'status', 'createdAt', 'updatedAt', 'price', 'total'].includes(key)) return;
    
    const formattedLabel = fieldLabel(key);
    
    container.innerHTML += `
      <div class="col-md-6">
        <div style="background: white; padding: 12px 16px; border-radius: 8px; border: 1px solid #e2e8f0;">
          <div style="font-size: 0.75rem; color: #64748b; text-transform: uppercase; font-weight: 700; margin-bottom: 4px;">${esc(formattedLabel)}</div>
          <div style="font-weight: 500; color: #0f182e; word-break: break-word;">${esc(value || '—')}</div>
        </div>
      </div>
    `;
  });

  // Open the Bootstrap Modal
  const modal = new bootstrap.Modal(document.getElementById('reservationModal'));
  modal.show();
}

function initReservationAdmin() {
  if (!document.getElementById('reservations-tbody')) return;
  if (window.DanahFirebase?.db) {
    initFirebaseRef();
    loadReservations();
  } else {
    window.addEventListener('admin-auth-ready', () => {
      initFirebaseRef();
      loadReservations();
    }, { once: true });
  }
}

if (typeof window.danahOnPageReady === 'function') {
  window.danahOnPageReady(initReservationAdmin);
} else {
  document.addEventListener('DOMContentLoaded', initReservationAdmin);
}

document.addEventListener('danah-lang-change', () => {
  if (document.getElementById('reservations-tbody')) loadReservations();
});
