import { collection, getDocs, updateDoc, doc, query, orderBy } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db;

function initFirebaseRef() {
    if (window.DanahFirebase && window.DanahFirebase.db) {
        db = window.DanahFirebase.db;
    }
}
let currentReservations = []; // Store locally for the modal

async function loadReservations() {
  initFirebaseRef();
  const tbody = document.getElementById('reservations-tbody');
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
    document.getElementById('stat-total').textContent = currentReservations.length;
    document.getElementById('stat-new').textContent = newCount;

    if (currentReservations.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-center py-5">No reservations found.</td></tr>';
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
          <td class="fw-bold">${name}</td>
          <td>${contact}</td>
          <td>${target}</td>
          <td>${dateUrgency}</td>
          <td><span class="status-badge ${status === 'new' ? 'warn' : 'good'}">${status}</span></td>
          <td class="row-actions">
            <button class="ra-btn view btn-view-details" data-id="${r.id}" title="View Full Details"><i class="fas fa-eye"></i></button>
            ${status === 'new' ? `<button class="ra-btn view btn-mark-contact" data-id="${r.id}" title="Mark Contacted" style="background:#dcfce7; color:#166534;"><i class="fas fa-check"></i></button>` : ''}
          </td>
        </tr>`;
    }).join('');

    bindReservationActions();
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-danger">Failed to load data.</td></tr>';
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
    markBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';
    await updateDoc(doc(db, "reservation_requests", data.id), { status: 'contacted' });
    bootstrap.Modal.getInstance(document.getElementById('reservationModal')).hide();
    loadReservations();
  };
  markBtn.style.display = (data.status === 'new' || !data.status) ? 'block' : 'none';

  // Dynamically generate UI cards for every piece of data in the payload
  // Ignores internal keys like 'id', 'status', 'createdAt'
  Object.entries(data).forEach(([key, value]) => {
    if (['id', 'status', 'createdAt', 'updatedAt', 'price', 'total'].includes(key)) return;
    
    // Format camelCase keys to Title Case (e.g., "travelDate" -> "Travel Date")
    const formattedLabel = key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
    
    container.innerHTML += `
      <div class="col-md-6">
        <div style="background: white; padding: 12px 16px; border-radius: 8px; border: 1px solid #e2e8f0;">
          <div style="font-size: 0.75rem; color: #64748b; text-transform: uppercase; font-weight: 700; margin-bottom: 4px;">${formattedLabel}</div>
          <div style="font-weight: 500; color: #0f182e; word-break: break-word;">${value || '—'}</div>
        </div>
      </div>
    `;
  });

  // Open the Bootstrap Modal
  const modal = new bootstrap.Modal(document.getElementById('reservationModal'));
  modal.show();
}

loadReservations();