// ==========================================
// AIRBNB-STYLE HOTEL MAP & FIRESTORE ENGINE
// File: src/assets/js/hotel-search-engine.js
// ==========================================
import { doc, getDoc, collection, query, where, getDocs } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let map;
let markers = [];

// Initialize Google Map Viewport (Triggered by Google Maps API callback)
window.initHotelMap = function() {
  const mapElement = document.getElementById("hotel-map-viewport");
  if (!mapElement) return;

  const defaultCenter = { lat: 24.7136, lng: 46.6753 }; // Riyadh Default Coordinates
  map = new google.maps.Map(mapElement, {
    zoom: 6,
    center: defaultCenter,
    mapId: "DANAH_HOTEL_MAP", // Optional: If you use advanced markers
    disableDefaultUI: true,
    zoomControl: true
  });
};

// Event Trigger: Destination Change
document.getElementById('hotel-city-select')?.addEventListener('change', async (e) => {
  const selectedCity = e.target.value;
  if (!selectedCity) return;

  const telemetryBox = document.getElementById('search-telemetry');
  const loader = document.getElementById('telemetry-loader');
  const resultsBox = document.getElementById('telemetry-results');
  const targetCitySpan = document.getElementById('target-city-name');
  const resultsCountSpan = document.getElementById('results-count');
  const listContainer = document.getElementById('hotel-results-list');

  // 1. Trigger Visual Searching State
  if (telemetryBox) telemetryBox.style.display = 'block';
  if (loader) loader.style.display = 'flex';
  if (resultsBox) resultsBox.style.display = 'none';
  if (targetCitySpan) targetCitySpan.innerText = selectedCity;
  if (listContainer) listContainer.innerHTML = '';

  // Simulate network telemetry sweep
  setTimeout(async () => {
    try {
      const db = window.DanahFirebase?.db;
      if (!db) throw new Error("Database uninitialized.");
      
      // 2. Fetch Hotels for Selected City from Firestore
      const q = query(collection(db, 'hotels'), where('city', '==', selectedCity), where('active', '==', true));
      const snap = await getDocs(q);

      // Clear existing map pins
      markers.forEach(m => m.setMap(null));
      markers = [];

      if (snap.empty) {
        if (loader) loader.style.display = 'none';
        if (resultsBox) {
          resultsBox.style.display = 'block';
          resultsBox.className = 'fw-bold text-warning mt-2';
          resultsBox.innerHTML = `<i class="fas fa-exclamation-triangle me-1"></i> No active hotels logged in ${selectedCity}`;
        }
        return;
      }

      // 3. Render Results & Map Pins
      let count = 0;
      let bounds = new google.maps.LatLngBounds();

      snap.forEach(docSnap => {
        count++;
        const hotel = docSnap.data();
        
        // Append Hotel Card to UI
        if (listContainer) {
          listContainer.innerHTML += `
            <div class="hotel-card p-3 mb-2 rounded border bg-card" style="border: 1px solid var(--border); margin-bottom: 10px;">
              <h6 class="mb-1 fw-bold">${hotel.name}</h6>
              <p class="small text-muted mb-1"><i class="fas fa-star text-warning"></i> ${hotel.rating || '4.5'} | ${hotel.district || 'City Center'}</p>
              <strong class="text-primary" style="color: var(--blue);">${hotel.pricePerNight || 'SAR ---'} / night</strong>
            </div>
          `;
        }

        // Add Marker to Map
        if (hotel.coordinates && map) {
          const pos = { lat: hotel.coordinates.latitude, lng: hotel.coordinates.longitude };
          const marker = new google.maps.Marker({
            position: pos,
            map: map,
            title: hotel.name
          });
          markers.push(marker);
          bounds.extend(pos);
        }
      });

      // Recenter Map to fit all retrieved hotel pins
      if (markers.length > 0 && map) {
        map.fitBounds(bounds);
      }

      // 4. Update Telemetry Box State
      if (loader) loader.style.display = 'none';
      if (resultsBox) {
        resultsBox.style.display = 'block';
        resultsBox.className = 'fw-bold text-success mt-2';
        if (resultsCountSpan) resultsCountSpan.innerText = count;
      }

    } catch (err) {
      console.error("Hotel query error:", err);
      if (loader) loader.style.display = 'none';
    }
  }, 800);
});