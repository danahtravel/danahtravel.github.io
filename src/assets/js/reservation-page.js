(function () {
  'use strict';

  /* ============================================================
     DYNAMIC RESERVATION & HOTEL MAP ENGINE
     File: src/assets/js/reservation-page.js
  ============================================================ */
  
  let currentStep = 1;
  let map;
  let markers = [];
  let db;

  // Wait for Firebase to initialize
  document.addEventListener('DOMContentLoaded', () => {
    if (window.DanahFirebase?.db) {
      db = window.DanahFirebase.db;
      initReservationEngine();
    } else {
      window.addEventListener('firebase-ready', () => {
        db = window.DanahFirebase.db;
        initReservationEngine();
      });
    }
  });

  async function initReservationEngine() {
    prefillForUser();
    await loadMasterPayload();
    setupStepper();
  }

  // ---------- 1. SYNC MASTER PAYLOAD ----------
  async function loadMasterPayload() {
    try {
      const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
      const configSnap = await getDoc(doc(db, 'system_configs', 'reservation_dropdowns'));
      
      const destSelect = document.getElementById('res-destination');
      const pkgSelect = document.getElementById('res-package');
      const budgetSelect = document.getElementById('res-budget');

      if (configSnap.exists()) {
        const data = configSnap.data();
        
        if (destSelect && data.destinations) {
          destSelect.innerHTML = '<option value="">-- Select Destination --</option>' + 
            data.destinations.map(d => `<option value="${d}">${d}</option>`).join('');
        }
        if (pkgSelect && data.packages) {
          pkgSelect.innerHTML = '<option value="">-- Select Package --</option>' + 
            data.packages.map(p => `<option value="${p}">${p}</option>`).join('');
        }
        if (budgetSelect && data.budgets) {
          budgetSelect.innerHTML = '<option value="">-- Select Budget --</option>' + 
            data.budgets.map(b => `<option value="${b}">${b}</option>`).join('');
        }
      }
    } catch (err) {
      console.error("[Defensive Boundary] Failed to load Master Payload:", err);
    }
  }

  // ---------- 2. GOOGLE MAPS & HOTEL SEARCH ----------
  window.initHotelMap = function() {
    const mapElement = document.getElementById("hotel-map-viewport");
    if (!mapElement) return;

    // Default view: Center of KSA
    map = new google.maps.Map(mapElement, {
      zoom: 5,
      center: { lat: 23.8859, lng: 45.0792 }, 
      disableDefaultUI: true,
      zoomControl: true
    });
  };

  // Trigger search when Destination changes
  document.getElementById('res-destination')?.addEventListener('change', async (e) => {
    const selectedCity = e.target.value;
    if (!selectedCity) return;

    const { collection, query, where, getDocs } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
    
    const telemetryBox = document.getElementById('search-telemetry');
    const loader = document.getElementById('telemetry-loader');
    const resultsBox = document.getElementById('telemetry-results');
    const listContainer = document.getElementById('hotel-results-list');
    
    // Reset selected hotel
    document.getElementById('selected-hotel-name').value = "None Selected";

    telemetryBox.style.display = 'block';
    loader.style.display = 'flex';
    resultsBox.style.display = 'none';
    document.getElementById('target-city-name').innerText = selectedCity;
    listContainer.innerHTML = '';

    // Artificial delay for operational feel
    setTimeout(async () => {
      try {
        const q = query(collection(db, 'hotels'), where('city', '==', selectedCity), where('active', '==', true));
        const snap = await getDocs(q);

        // Clear Map Markers
        markers.forEach(m => m.setMap(null));
        markers = [];

        if (snap.empty) {
          loader.style.display = 'none';
          resultsBox.style.display = 'block';
          resultsBox.className = 'fw-bold text-warning small mt-2';
          resultsBox.innerHTML = `<i class="fas fa-exclamation-triangle me-1"></i> No active hotels logged in ${selectedCity}`;
          return;
        }

        let count = 0;
        let bounds = new google.maps.LatLngBounds();

        snap.forEach(docSnap => {
          count++;
          const hotel = docSnap.data();
          const hotelId = docSnap.id;
          
          listContainer.innerHTML += `
            <div class="hotel-card p-2 mb-2 rounded border bg-white" style="cursor: pointer; transition: 0.2s;" onclick="selectHotel('${hotel.name}', this)">
              <h6 class="mb-1 fw-bold text-dark" style="font-size: 0.9rem;">${hotel.name}</h6>
              <p class="small text-muted mb-1" style="font-size: 0.75rem;"><i class="fas fa-star text-warning"></i> ${hotel.rating || '4.5'} | ${hotel.district}</p>
              <div class="d-flex justify-content-between align-items-center">
                <strong class="text-primary" style="font-size: 0.85rem;">${hotel.pricePerNight} / night</strong>
                <button type="button" class="btn btn-sm btn-outline-primary" style="font-size: 0.7rem; padding: 2px 8px;">Select</button>
              </div>
            </div>
          `;

          if (hotel.coordinates && map) {
            const pos = { lat: hotel.coordinates.latitude, lng: hotel.coordinates.longitude };
            const marker = new google.maps.Marker({ position: pos, map: map, title: hotel.name });
            markers.push(marker);
            bounds.extend(pos);
          }
        });

        if (markers.length > 0 && map) map.fitBounds(bounds);

        loader.style.display = 'none';
        resultsBox.style.display = 'block';
        resultsBox.className = 'fw-bold text-success small mt-2';
        document.getElementById('results-count').innerText = count;

      } catch (err) {
        console.error("Hotel query error:", err);
        loader.style.display = 'none';
      }
    }, 800);
  });

  // Global function to handle hotel selection in UI
  window.selectHotel = function(hotelName, cardElement) {
    document.getElementById('selected-hotel-name').value = hotelName;
    document.querySelectorAll('.hotel-card').forEach(c => {
      c.style.border = "1px solid var(--border)";
      c.style.background = "#fff";
      c.querySelector('button').innerText = "Select";
      c.querySelector('button').classList.replace('btn-primary', 'btn-outline-primary');
    });
    cardElement.style.border = "2px solid var(--blue)";
    cardElement.style.background = "rgba(var(--blue-rgb), 0.05)";
    cardElement.querySelector('button').innerText = "Selected";
    cardElement.querySelector('button').classList.replace('btn-outline-primary', 'btn-primary');
  };

  // ---------- 3. STEPPER & VALIDATION ----------
  function setupStepper() {
    const stepContents = document.querySelectorAll('.res-step-content');
    const stepIndicators = document.querySelectorAll('.res-step');

    function showStep(step) {
      stepContents.forEach((s, i) => s.style.display = (i + 1 === step) ? 'block' : 'none');
      stepIndicators.forEach((ind, i) => {
        if (i + 1 === step) ind.classList.add('done');
        else if (i + 1 < step) ind.classList.add('done');
        else ind.classList.remove('done');
      });
      currentStep = step;
    }

    document.querySelectorAll('.next-step').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = parseInt(btn.dataset.next);
        if (validateStep(currentStep)) {
          showStep(next);
          if (next === 3) generateSummary();
        }
      });
    });

    document.querySelectorAll('.prev-step').forEach(btn => {
      btn.addEventListener('click', () => showStep(parseInt(btn.dataset.prev)));
    });
  }

  function validateStep(step) {
    if (step === 1) {
      const name = document.getElementById('res-fullname')?.value.trim();
      const phone = document.getElementById('res-phone')?.value.trim();
      if (!name || !phone) { alert('Full Name and Phone are required.'); return false; }
    }
    if (step === 2) {
      const dest = document.getElementById('res-destination')?.value.trim();
      if (!dest) { alert('Destination is required.'); return false; }
    }
    return true;
  }

  function generateSummary() {
    const dest = document.getElementById('res-destination')?.value || '';
    const hotel = document.getElementById('selected-hotel-name')?.value || 'No specific hotel chosen';
    const travelDate = document.getElementById('res-travel-date')?.value || '';
    const pkg = document.getElementById('res-package')?.value || '';
    const budget = document.getElementById('res-budget')?.value || '';

    const summaryDiv = document.getElementById('reservation-summary');
    if (summaryDiv) {
      summaryDiv.innerHTML = `
        <div class="row">
          <div class="col-6"><p><strong>Destination:</strong> ${dest}</p></div>
          <div class="col-6"><p><strong>Selected Hotel:</strong> ${hotel}</p></div>
          <div class="col-6"><p><strong>Travel Date:</strong> ${travelDate}</p></div>
          <div class="col-6"><p><strong>Package:</strong> ${pkg}</p></div>
          <div class="col-6"><p><strong>Budget:</strong> ${budget}</p></div>
        </div>
      `;
    }
  }

  // ---------- 4. FIRESTORE SUBMISSION ----------
  document.getElementById('submit-reservation')?.addEventListener('click', async (e) => {
    if (!document.getElementById('agree-terms')?.checked) {
      alert('Please agree to the Terms of Service.'); return;
    }
    
    const btn = e.target;
    const msgDiv = document.getElementById('res-msg');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
    
    try {
      const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
      const user = window.DanahFirebase?.auth?.currentUser;

      const formData = {
        fullName: document.getElementById('res-fullname').value,
        phone: document.getElementById('res-phone').value,
        email: document.getElementById('res-email').value,
        destination: document.getElementById('res-destination').value,
        selectedHotel: document.getElementById('selected-hotel-name').value,
        travelDate: document.getElementById('res-travel-date').value,
        packageType: document.getElementById('res-package').value,
        budget: document.getElementById('res-budget').value,
        notes: document.getElementById('res-notes').value,
        uid: user ? user.uid : null,
        status: 'new',
        createdAt: serverTimestamp()
      };

      await addDoc(collection(db, "reservation_requests"), formData);
      
      msgDiv.style.display = 'block';
      msgDiv.className = 'form-msg ok text-success fw-bold';
      msgDiv.innerHTML = '<i class="fas fa-check-circle me-2"></i> Request secured! A consultant will contact you shortly.';
      
      setTimeout(() => { window.location.href = '/index.html'; }, 3000);

    } catch (err) {
      console.error('Submission failed:', err);
      msgDiv.style.display = 'block';
      msgDiv.className = 'form-msg bad text-danger fw-bold';
      msgDiv.innerHTML = `<i class="fas fa-exclamation-circle me-2"></i> ${err.message}`;
      btn.disabled = false;
      btn.innerHTML = 'Submit Request';
    }
  });

  // ---------- 5. PREFILL ----------
  async function prefillForUser() {
    const user = window.DanahFirebase?.auth?.currentUser;
    if (!user) return;
    try {
      const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
      const snap = await getDoc(doc(db, "users", user.uid));
      if (snap.exists()) {
        const data = snap.data();
        if (data.fullName) document.getElementById('res-fullname').value = data.fullName;
        if (data.phone) document.getElementById('res-phone').value = data.phone;
        if (user.email) document.getElementById('res-email').value = user.email;
      }
    } catch (e) {}
  }

})();