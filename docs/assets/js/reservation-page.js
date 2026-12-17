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

  function activeLang() {
    try {
      const stored = localStorage.getItem('danah-lang');
      if (stored === 'ar' || stored === 'en') return stored;
    } catch (_) {}
    return document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
  }

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function readCartItems() {
    try {
      if (window.DanahCart && typeof window.DanahCart.getItems === 'function') {
        return window.DanahCart.getItems();
      }
      const raw = localStorage.getItem('danah_cart_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function initCartHandoff() {
    const params = new URLSearchParams(window.location.search);
    if ((params.get('source') || '').trim().toLowerCase() !== 'cart') return;

    const items = readCartItems();
    if (!items.length) return;

    function buildSummaryLines(itemsList, isAr) {
      let total = 0;
      const lines = itemsList.map((it) => {
        const title = isAr ? (it.titleAr || it.title) : (it.title || it.titleAr);
        const qty = Number(it.qty) || 1;
        const unit = Number(it.unitPriceSar) || 0;
        const sub = Math.round(qty * unit * 100) / 100;
        total += sub;
        return `- ${title} x${qty} (SAR ${sub.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;
      });
      total = Math.round(total * 100) / 100;
      return { lines, total };
    }

    function renderBannerAndNotes() {
      const isAr = activeLang() === 'ar';
      const { lines, total } = buildSummaryLines(items, isAr);
      const totalFmt = `SAR ${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

      const notesEl = document.getElementById('res-notes');
      const headerTag = '--- Cart Summary ---';
      if (notesEl && (!notesEl.value.trim() || notesEl.value.indexOf(headerTag) === 0)) {
        notesEl.value = `${headerTag}\n${lines.join('\n')}\nTotal: ${totalFmt}`;
      }

      const anchor = document.querySelector('.res-step-content') || document.getElementById('reservation-summary');
      if (!anchor || !anchor.parentElement) return;

      let banner = document.getElementById('res-cart-banner');
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'res-cart-banner';
        banner.className = 'reservation-cart-banner';
        anchor.parentElement.insertBefore(banner, anchor);
      }

      banner.innerHTML =
        `<div class="res-cart-banner-head">` +
          `<strong><i class="fas fa-shopping-cart me-2" aria-hidden="true"></i>${esc(isAr ? '\u062a\u0645 \u0627\u0633\u062a\u064a\u0631\u0627\u062f \u0639\u0646\u0627\u0635\u0631 \u0627\u0644\u0633\u0644\u0629' : 'Imported Cart Items')}</strong>` +
          `<span class="res-cart-banner-total">${esc(totalFmt)}</span>` +
        `</div>` +
        `<ul class="res-cart-banner-list">${lines.map((l) => `<li>${esc(l.replace(/^- /, ''))}</li>`).join('')}</ul>` +
        `<div class="res-cart-banner-note">${esc(isAr
          ? '\u062a\u0645 \u0625\u0631\u0641\u0627\u0642 \u0647\u0630\u0647 \u0627\u0644\u0639\u0646\u0627\u0635\u0631 \u062a\u0644\u0642\u0627\u0626\u064a\u0627\u064b \u0641\u064a \u062d\u0642\u0644 \u0627\u0644\u0645\u0644\u0627\u062d\u0638\u0627\u062a \u0644\u062a\u0623\u0643\u064a\u062f \u0627\u0644\u062d\u062c\u0632.'
          : 'These items have been automatically attached to your request notes for final confirmation.')}</div>`;
    }

    renderBannerAndNotes();
    window.addEventListener('danah-lang-change', renderBannerAndNotes);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initCartHandoff();

    if (window.DanahFirebase?.db) {
      db = window.DanahFirebase.db;
      initReservationEngine();
    } else {
      const mountOnce = () => {
        if (db || !window.DanahFirebase?.db) return;
        db = window.DanahFirebase.db;
        initReservationEngine();
      };
      window.addEventListener('firebase-ready', mountOnce);
      window.addEventListener('danah-ready', mountOnce);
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
            data.destinations.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
        }
        if (pkgSelect && data.packages) {
          pkgSelect.innerHTML = '<option value="">-- Select Package --</option>' +
            data.packages.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
        }
        if (budgetSelect && data.budgets) {
          budgetSelect.innerHTML = '<option value="">-- Select Budget --</option>' +
            data.budgets.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
        }
      }
    } catch (err) {
      console.error("[Defensive Boundary] Failed to load Master Payload:", err);
    }
  }

  // ---------- 2. GOOGLE MAPS & HOTEL SEARCH ----------
  window.initHotelMap = function () {
    const mapElement = document.getElementById("hotel-map-viewport");
    if (!mapElement) return;

    map = new google.maps.Map(mapElement, {
      zoom: 5,
      center: { lat: 23.8859, lng: 45.0792 },
      disableDefaultUI: true,
      zoomControl: true
    });
  };

  document.getElementById('res-destination')?.addEventListener('change', async (e) => {
    const selectedCity = e.target.value;
    if (!selectedCity || !db) return;

    const { collection, query, where, getDocs } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");

    const telemetryBox = document.getElementById('search-telemetry');
    const loader = document.getElementById('telemetry-loader');
    const resultsBox = document.getElementById('telemetry-results');
    const listContainer = document.getElementById('hotel-results-list');

    document.getElementById('selected-hotel-name').value = "None Selected";

    telemetryBox.style.display = 'block';
    loader.style.display = 'flex';
    resultsBox.style.display = 'none';
    document.getElementById('target-city-name').innerText = selectedCity;
    listContainer.innerHTML = '';

    setTimeout(async () => {
      try {
        const q = query(collection(db, 'hotels'), where('city', '==', selectedCity), where('active', '==', true));
        const snap = await getDocs(q);

        markers.forEach(m => m.setMap(null));
        markers = [];

        if (snap.empty) {
          loader.style.display = 'none';
          resultsBox.style.display = 'block';
          resultsBox.className = 'fw-bold text-warning small mt-2';
          resultsBox.innerHTML = `<i class="fas fa-exclamation-triangle me-1"></i> No active hotels logged in ${esc(selectedCity)}`;
          return;
        }

        let count = 0;
        let bounds = new google.maps.LatLngBounds();

        snap.forEach(docSnap => {
          count++;
          const hotel = docSnap.data();

          listContainer.innerHTML += `
            <div class="hotel-card p-2 mb-2 rounded border bg-white" style="cursor: pointer; transition: 0.2s;" onclick="selectHotel('${esc(hotel.name)}', this)">
              <h6 class="mb-1 fw-bold text-dark" style="font-size: 0.9rem;">${esc(hotel.name)}</h6>
              <p class="small text-muted mb-1" style="font-size: 0.75rem;"><i class="fas fa-star text-warning"></i> ${esc(hotel.rating || '4.5')} | ${esc(hotel.district)}</p>
              <div class="d-flex justify-content-between align-items-center">
                <strong class="text-primary" style="font-size: 0.85rem;">${esc(hotel.pricePerNight)} / night</strong>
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

  window.selectHotel = function (hotelName, cardElement) {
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
        if (i + 1 <= step) ind.classList.add('done');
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
    const notes = document.getElementById('res-notes')?.value || '';

    const summaryDiv = document.getElementById('reservation-summary');
    if (summaryDiv) {
      summaryDiv.innerHTML = `
        <div class="row">
          <div class="col-6"><p><strong>Destination:</strong> ${esc(dest)}</p></div>
          <div class="col-6"><p><strong>Selected Hotel:</strong> ${esc(hotel)}</p></div>
          <div class="col-6"><p><strong>Travel Date:</strong> ${esc(travelDate)}</p></div>
          <div class="col-6"><p><strong>Package:</strong> ${esc(pkg)}</p></div>
          <div class="col-6"><p><strong>Budget:</strong> ${esc(budget)}</p></div>
          ${notes ? `<div class="col-12"><p style="white-space:pre-line;"><strong>Notes:</strong>\n${esc(notes)}</p></div>` : ''}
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
      msgDiv.innerHTML = `<i class="fas fa-exclamation-circle me-2"></i> ${esc(err.message)}`;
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