(function () {
'use strict';

/* ============================================================
   TOAST SYSTEM (required by all Add‑on buttons & alerts)
============================================================ */
const TICONS = { success:'fa-check-circle', warn:'fa-triangle-exclamation', error:'fa-xmark-circle', info:'fa-circle-info' };

function showToast(type, title, msg, dur = 4500) {
const container = document.getElementById('toast-container');
if (!container) return;

const toast = Object.assign(document.createElement('div'), {
  className: 'toast-item',
  innerHTML: `
    <div style="width:30px;height:30px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:.8rem;flex-shrink:0;
      background:${type==='success'?'rgba(16,185,129,.1)':type==='warn'?'rgba(245,158,11,.1)':type==='error'?'rgba(239,68,68,.1)':'var(--blue-light)'};
      color:${type==='success'?'var(--green)':type==='warn'?'var(--amber)':type==='error'?'var(--red)':'var(--blue)'}">
      <i class="fas ${TICONS[type]}"></i></div>
    <div style="flex:1;min-width:0;">
      <div style="font-size:.835rem;font-weight:700;color:var(--text-h);margin-bottom:2px;">${title}</div>
      <div style="font-size:.76rem;color:var(--text-muted);line-height:1.45;">${msg}</div>
    </div>
    <button onclick="this.closest('.toast-item').remove()" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:.75rem;padding:2px;margin-left:auto;align-self:flex-start;"><i class="fas fa-times"></i></button>`
});
Object.assign(toast.style, {
  display:'flex', alignItems:'flex-start', gap:'11px',
  background:'var(--bg-card)', border:'1px solid var(--border)',
  borderRadius:'13px', padding:'13px 16px', boxShadow:'var(--shadow-lg)',
  minWidth:'280px', maxWidth:'360px', pointerEvents:'all',
  animation:'toast-in .32s ease both'
});
container.prepend(toast);
setTimeout(() => {
  toast.style.animation = 'toast-out .3s ease forwards';
  setTimeout(() => toast.remove(), 320);
}, dur);
}
window.showToast = showToast;

if (!document.querySelector('#toast-styles')) {
const style = document.createElement('style');
style.id = 'toast-styles';
style.textContent = `
  @keyframes toast-in  { from { opacity:0; transform:translateX(26px) scale(.96); } to { opacity:1; transform:none; } }
  @keyframes toast-out { to   { opacity:0; transform:translateX(26px) scale(.96); } }
`;
document.head.appendChild(style);
}

/* ============================================================
   PRICE ALERT FORM HANDLER
============================================================ */
function submitAlert(e) {
e.preventDefault();
const dest = document.getElementById('alert-dest')?.value || 'any destination';
showToast('success', 'Price Alert Set! 🔔', `You'll receive deal alerts for ${dest} to your email address.`);
const form = document.getElementById('price-alert-form');
if (form) form.reset();
}
window.submitAlert = submitAlert;

/* ============================================================
   LIVE BOOKING TICKER
============================================================ */
(function initLiveBookings() {
const card = document.getElementById('live-flight-card');
if (!card) return;

const ui = {
  route: document.getElementById('lf-route'),
  airline: document.getElementById('lf-airline'),
  status: document.getElementById('lf-status'),
  time: document.getElementById('lf-time'),
  dur: document.getElementById('lf-duration'),
  date: document.getElementById('lf-date'),
  icon: document.getElementById('lf-icon')
};

const feed = [
  { en: { route: "Riyadh → Dubai", flight: "Emirates · EK 802", status: "Just Booked!", time: "08:45 AM", dur: "1h 50m", date: "Today" }, ar: { route: "الرياض ← دبي", flight: "طيران الإمارات · EK 802", status: "حُجز للتو!", time: "٠٨:٤٥ ص", dur: "١ س ٥٠ د", date: "اليوم" }, color: "var(--blue)", bg: "rgba(59,130,246,.1)", icon: "fa-ticket-alt" },
  { en: { route: "Jeddah → London", flight: "Saudia · SV 109", status: "Confirmed", time: "01:20 PM", dur: "6h 15m", date: "Tomorrow" }, ar: { route: "جدة ← لندن", flight: "الخطوط السعودية · SV 109", status: "مؤكد", time: "٠١:٢٠ م", dur: "٦ س ١٥ د", date: "غداً" }, color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-check-circle" },
  { en: { route: "Dammam → Maldives", flight: "Qatar Airways · QR 045", status: "Processing", time: "03:15 AM", dur: "7h 45m", date: "Next Week" }, ar: { route: "الدمام ← المالديف", flight: "الخطوط القطريّة · QR 045", status: "جاري المعالجة", time: "٠٣:١٥ ص", dur: "٧ س ٤٥ د", date: "الأسبوع القادم" }, color: "var(--amber)", bg: "rgba(245,158,11,.1)", icon: "fa-hourglass-half" }
];

let currentIndex = 0;
function renderCard() {
  const lang = document.documentElement.getAttribute('lang') || 'en';
  const data = feed[currentIndex];
  const text = data[lang];
  ui.route.textContent = text.route;
  ui.airline.textContent = text.flight;
  ui.status.textContent = text.status;
  ui.time.textContent = text.time;
  ui.dur.textContent = text.dur;
  ui.date.textContent = text.date;
  ui.icon.className = `fas ${data.icon}`;
  ui.status.style.color = data.color;
  ui.status.style.background = data.bg;
}
setInterval(() => {
  card.classList.add('fade-out');
  setTimeout(() => {
    currentIndex = (currentIndex + 1) % feed.length;
    renderCard();
    card.classList.remove('fade-out');
  }, 400);
}, 12000);
window.addEventListener('danah-lang-change', renderCard);
renderCard();
})();

/* ============================================================
   DYNAMIC FIRESTORE PRODUCTS GRID ENGINE (Patched to v10+ Modular SDK)
============================================================ */
import { collection, getDocs, query, where } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let cachedProducts = [];

async function initDynamicDestinations() {
  const grid = document.getElementById('packages-grid');
  if (!grid) return;

  grid.innerHTML = `<div class="col-12 text-center text-muted py-5">
    <i class="fas fa-circle-notch fa-spin fa-3x mb-3 text-primary"></i><br>
    <span class="fw-bold">Loading live packages from database...</span>
  </div>`;

  try {
    // Correct modular SDK syntax
    const db = window.DanahFirebase.db;
    const q = query(collection(db, "products"), where("status", "==", "active"));
    const snapshot = await getDocs(collection(window.DanahFirebase.db, "products"));

    cachedProducts = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    renderGrid('all');
  } catch (error) {
    console.error('[Firestore Error] Failed to fetch products catalog:', error);
    grid.innerHTML = `<div class="col-12 text-center text-danger py-5">
      <i class="fas fa-triangle-exclamation fa-3x mb-3"></i><br>
      <span class="fw-bold">Failed to load packages from database server.</span>
    </div>`;
  }
}

function renderGrid(filterRegion = 'all') {
  const grid = document.getElementById('packages-grid');
  if (!grid) return;

  const filtered = filterRegion === 'all' 
    ? cachedProducts 
    : cachedProducts.filter(p => p.region === filterRegion || p.location?.country?.toLowerCase() === filterRegion.toLowerCase());

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="col-12 text-center text-muted py-5">
      <i class="fas fa-folder-open fa-3x mb-3 opacity-50"></i><br>
      <span class="fw-bold" data-i18n="packages.dynamic.empty">No packages available for this category.</span>
    </div>`;
    return;
  }

  let htmlQueue = '';
  filtered.forEach(pkg => {
    const pkgId = pkg.id;
    const title = pkg.title || 'Curated Package';
    const location = pkg.location?.country || 'International';
    const total = pkg.pricing?.total_SAR ? parseFloat(pkg.pricing.total_SAR).toLocaleString() : '0.00';
    const thumb = pkg.media?.thumbnail || '/media/images/placeholders/package-default.jpg';
    
    htmlQueue += `
      <div class="col-md-6 col-lg-4">
        <div class="card-base package-card h-100 p-0 overflow-hidden" style="transition: transform 0.3s ease, box-shadow 0.3s ease;">
          <div style="position: relative; height: 220px; overflow: hidden;">
            <img src="${thumb}" class="w-100 h-100 object-fit-cover" alt="${title}">
            <div style="position: absolute; top: 15px; right: 15px; background: rgba(0,0,0,0.6); color: #fff; padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 0.8rem; backdrop-filter: blur(4px);">
              <i class="fas fa-crown text-warning me-1"></i> VIP
            </div>
          </div>
          <div class="p-4">
            <span class="badge bg-primary bg-opacity-10 text-primary mb-2 text-uppercase" style="letter-spacing: 1px;">Verified Stay</span>
            <h4 class="fw-bold mb-1" style="font-family: var(--ff-head);">${title}</h4>
            <div class="d-flex align-items-center gap-3 text-muted small fw-semibold my-3">
              <span><i class="fas fa-map-marker-alt me-1 text-primary"></i> ${location}</span>
            </div>
            <hr style="border-color: var(--border); margin: 15px 0;">
            <div class="d-flex justify-content-between align-items-end">
              <div>
                <div class="small text-muted text-uppercase fw-bold" style="font-size: 0.65rem; letter-spacing: 1px;">Total Package</div>
                <div class="fs-4 fw-black text-blue" style="line-height: 1;">SAR ${total}</div>
              </div>
              <button class="btn-blue btn-book-package" onclick="initiateCheckout('${pkgId}')">
                <span>Book Now</span>
              </button>
            </div>
          </div>
        </div>
      </div>`;
  });
  grid.innerHTML = htmlQueue;
}

// Bind filter buttons
const filters = document.querySelectorAll('.filter-btn');
if (filters) {
  filters.forEach(btn => {
    btn.addEventListener('click', (e) => {
      filters.forEach(b => {
        b.classList.remove('active', 'btn-blue');
        b.classList.add('btn-outline-secondary');
      });
      e.target.classList.remove('btn-outline-secondary');
      e.target.classList.add('active', 'btn-blue');
      renderGrid(e.target.getAttribute('data-region'));
    });
  });
}

// Dynamic Gateway Checkout Bridge
window.initiateCheckout = function(productId) {
  // Routes to the production checkout with the collection flag pointing to products
  window.location.href = `/checkout/?cartId=${productId}&collection=products`;
};

/* ============================================================
   AMADEUS GDS INQUIRY
============================================================ */
document.getElementById('gds-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Searching…';

  const payload = {
    from: document.getElementById('gds-from').value,
    to: document.getElementById('gds-to').value,
    depart: document.getElementById('gds-depart').value,
    return: document.getElementById('gds-return').value,
    pax: document.getElementById('gds-pax').value,
    cabin: document.getElementById('gds-cabin').value
  };

  try {
    const res = await fetch('https://api-xoc3s3equa-uc.a.run.app/api/amadeus/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    const resultsDiv = document.getElementById('gds-results');
    resultsDiv.style.display = 'block';
    if (data.success && data.flights && data.flights.length) {
      resultsDiv.innerHTML = data.flights.map(f => `<div class="card-base mb-2 p-2"><strong>${f.airline}</strong> – ${f.currency} ${f.price}</div>`).join('');
    } else {
      resultsDiv.innerHTML = '<p class="text-muted">No live flights found.</p>';
    }
  } catch (err) {
    alert('Live fare search error. Please try again later.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-search"></i> Search Live Fares';
  }
});

/* ============================================================
   TRAVEL COST CALCULATOR & QUOTE SUBMISSION ENGINE
============================================================ */
window.currentPax = 2;
const getEl = (id) => document.getElementById(id);
const setText = (id, text) => {
  const el = getEl(id);
  if (el) el.innerText = text;
};

window.changePax = function(delta) {
  const newPax = window.currentPax + delta;
  if (newPax >= 1 && newPax <= 12) {
    window.currentPax = newPax;
    const paxDisplay = getEl('pax-display');
    if (paxDisplay) paxDisplay.innerText = window.currentPax;
    window.calculate();
  }
};

window.calculate = function() {
  const regionEl = getEl('calc-region');
  const cabinEl  = getEl('calc-cabin');
  const starsEl  = getEl('calc-stars');
  const nightsEl = getEl('calc-nights');
  const monthEl  = getEl('calc-month');

  if (!regionEl || !cabinEl || !starsEl || !nightsEl) return;

  const baseFlightRates = { gulf: 800, europe: 1800, asia: 2400, americas: 3800, africa: 1600 };
  const cabinMultipliers = { economy: 1, premium_eco: 1.5, business: 3.5, first: 6 };
  const hotelRates = { '3': 300, '4': 500, '5': 850, 'luxury': 1800 };

  const region = regionEl.value;
  const cabin  = cabinEl.value;
  const stars  = starsEl.value;
  const nights = parseInt(nightsEl.value);
  const month  = parseInt(monthEl ? monthEl.value : 6); // Default June

  // Seasonality multiplier: Peak summer (6, 7, 8) or winter holiday (12) add a 15% surge
  const isPeakMonth = [6, 7, 8, 12].includes(month);
  const seasonalMultiplier = isPeakMonth ? 1.15 : 1.0;

  const addVisa      = getEl('add-visa')?.checked ?? false;
  const addInsurance = getEl('add-insurance')?.checked ?? false;
  const addTours     = getEl('add-tours')?.checked ?? false;
  const addTransfers = getEl('add-transfers')?.checked ?? false;
  const addSim       = getEl('add-sim')?.checked ?? false;
  const addLounge    = getEl('add-lounge')?.checked ?? false;

  const totalFlights = Math.round((baseFlightRates[region] * cabinMultipliers[cabin] * seasonalMultiplier) * window.currentPax);
  const roomsNeeded  = Math.ceil(window.currentPax / 2);
  const totalHotel   = Math.round((hotelRates[stars] * seasonalMultiplier) * nights * roomsNeeded);

  let totalVisa      = addVisa ? 500 * window.currentPax : 0;
  let totalInsurance = addInsurance ? 150 * window.currentPax : 0;
  let otherAddons    = 0;
  if (addTours)      otherAddons += 400 * window.currentPax;
  if (addTransfers)  otherAddons += 280;
  if (addSim)        otherAddons += 89 * window.currentPax;
  if (addLounge)     otherAddons += 180 * window.currentPax;

  const subtotal  = totalFlights + totalHotel + totalVisa + totalInsurance + otherAddons;
  const serviceFee = Math.round(subtotal * 0.05);
  const finalTotal = subtotal + serviceFee;
  const perPerson  = Math.round(finalTotal / window.currentPax);

  const fmt = n => Math.round(n).toLocaleString('en-US');

  setText('r-flights', fmt(totalFlights));
  setText('r-pax', `(${window.currentPax} pax)`);
  setText('r-hotel', fmt(totalHotel));
  setText('r-nights', `(${nights} nights / ${roomsNeeded} room${roomsNeeded > 1 ? 's' : ''})`);
  setText('r-visa', fmt(totalVisa));
  setText('r-insurance', fmt(totalInsurance));
  setText('r-addons', fmt(otherAddons));
  setText('r-service', fmt(serviceFee));
  setText('r-total', fmt(finalTotal));

  const isAr = document.documentElement.lang === 'ar';
  setText('r-perperson', isAr ? `للشخص الواحد: SAR ${fmt(perPerson)}` : `Per person: SAR ${fmt(perPerson)}`);

  const visaRow = getEl('r-visa-row');
  if (visaRow) visaRow.style.opacity = addVisa ? 1 : 0.4;
};

// --- CONNECTING QUOTE BUTTON TO FIRESTORE ---
window.submitCustomQuoteRequest = async function() {
  const btn = document.querySelector('.btn-get-quote');
  if (!btn) return;

  const originalHtml = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting to Danah Team...';

  try {
    const quotePayload = {
      region: getEl('calc-region').value,
      cabin: getEl('calc-cabin').value,
      hotelRating: getEl('calc-stars').value,
      travelMonth: getEl('calc-month').value,
      passengers: window.currentPax,
      nights: getEl('calc-nights').value,
      estimatedTotalSAR: getEl('r-total').innerText,
      status: 'pending_review',
      createdAt: window.DanahFirebase.firebase.firestore.FieldValue.serverTimestamp()
    };

    // Push directly to the existing 'reservation_requests' collection in Firestore
    await window.DanahFirebase.db.collection('reservation_requests').add(quotePayload);

    showToast('success', 'Quote Request Dispatched!', 'A Danah consultant will review your custom itinerary and call you within 2 hours.');
  } catch (err) {
    console.error('[Quote Submission Error]', err);
    showToast('error', 'Submission Failed', 'Could not sync quote request with database. Please try again.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
};
/* ============================================================
   MEMBERSHIP BILLING & COMPARISON TABLE TOGGLES
============================================================ */
window.toggleBilling = function() {
  const toggleBtn   = document.getElementById('billing-toggle');
  const lblAnnual   = document.getElementById('lbl-annual');
  const lblMonthly  = document.getElementById('lbl-monthly');
  const priceNodes  = document.querySelectorAll('.mem-p');
  const perNodes    = document.querySelectorAll('.mem-per');

  const isAnnual = toggleBtn.classList.contains('active');
  if (isAnnual) {
    toggleBtn.classList.remove('active');
    lblAnnual.classList.remove('on');
    lblMonthly.classList.add('on');
    priceNodes.forEach(node => node.innerText = node.getAttribute('data-monthly'));
    perNodes.forEach(node => node.innerText = document.documentElement.lang === 'ar' ? 'شهر' : 'month');
  } else {
    toggleBtn.classList.add('active');
    lblMonthly.classList.remove('on');
    lblAnnual.classList.add('on');
    priceNodes.forEach(node => node.innerText = node.getAttribute('data-annual'));
    perNodes.forEach(node => node.innerText = document.documentElement.lang === 'ar' ? 'سنة' : 'year');
  }
};

window.toggleCompare = function() {
  const table = document.getElementById('compare-table');
  const btn   = document.getElementById('compare-btn');
  if (!table || !btn) return;
  table.classList.toggle('open');
  btn.classList.toggle('open');
  const icon = btn.querySelector('i:last-child');
  if (icon) icon.style.transform = table.classList.contains('open') ? 'rotate(180deg)' : '';
  const textNode = btn.childNodes[0];
  if (textNode) textNode.textContent = table.classList.contains('open') ? ' Hide Comparison ' : ' Compare All Features ';
};

function initPackagePeriod() {
  const btns = document.querySelectorAll('#pkg-period .csw-btn');
  btns.forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#pkg-period .csw-btn').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
      const period = btn.dataset.period;
      document.querySelectorAll('.pkg-nights').forEach(el => el.textContent = period);
      document.querySelectorAll('.pkg-price').forEach(el => {
        const raw = el.dataset[period];
        el.textContent = parseInt(raw).toLocaleString();
      });
    });
  });
}

/* ============================================================
   PAGE INITIALIZATION
============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  // Fire dynamic database loader
  initDynamicDestinations();

  try {
    if (window.calculate) window.calculate();
  } catch (e) {
    console.error('Initial calculate failed:', e);
  }

  initPackagePeriod();

  // Custom cursor
  const dot  = document.getElementById('cursor-dot');
  const ring = document.getElementById('cursor-ring');
  if (dot && ring) {
    document.addEventListener('mousemove', e => {
      dot.style.left = e.clientX + 'px';
      dot.style.top  = e.clientY + 'px';
      ring.style.left = e.clientX + 'px';
      ring.style.top  = e.clientY + 'px';
    });
    document.querySelectorAll('a, button, input, select, .dest-card, .addon-card, .mem-card, .price-card, .addon-check').forEach(el => {
      el.addEventListener('mouseenter', () => { dot.classList.add('grow'); ring.classList.add('grow'); });
      el.addEventListener('mouseleave', () => { dot.classList.remove('grow'); ring.classList.remove('grow'); });
    });
  }

  // Theme toggle
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    let dark = false;
    themeToggle.addEventListener('click', () => {
      dark = !dark;
      document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
      const icon = document.getElementById('theme-icon');
      if (icon) icon.className = dark ? 'fas fa-sun' : 'fas fa-moon';
    });
  }

  // Navbar scroll & Back to top
  const nav = document.getElementById('nav');
  const btt = document.getElementById('btt');
  window.addEventListener('scroll', () => {
    if (nav) nav.classList.toggle('scrolled', window.scrollY > 50);
    if (btt) btt.classList.toggle('show', window.scrollY > 400);
  });
  if (btt) btt.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  // Scroll reveal animations
  const revObserver = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('show'); revObserver.unobserve(e.target); } });
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal, .reveal-left, .reveal-right').forEach(el => revObserver.observe(el));

  // Hero particle canvas
  (function initHeroCanvas() {
    const canvas = document.getElementById('hero-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let W, H, particles;
    function resize() { W = canvas.width = canvas.offsetWidth; H = canvas.height = canvas.offsetHeight; }
    class Particle {
      constructor() { this.reset(true); }
      reset(initial = false) {
        this.x = Math.random() * W;
        this.y = initial ? Math.random() * H : (Math.random() > 0.5 ? -5 : H + 5);
        this.vx = (Math.random() - 0.5) * 0.35;
        this.vy = (Math.random() - 0.5) * 0.35;
        this.r = Math.random() * 1.8 + 0.4;
        this.alpha = Math.random() * 0.55 + 0.15;
      }
      update() {
        this.x += this.vx;
        this.y += this.vy;
        if (this.x < 0 || this.x > W || this.y < 0 || this.y > H) this.reset(false);
      }
      draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(147,197,253,${this.alpha})`;
        ctx.fill();
      }
    }
    function drawConnections() {
      const len = particles.length;
      const maxD = 110;
      for (let i = 0; i < len; i++) {
        for (let j = i + 1; j < len; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < maxD) {
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.strokeStyle = `rgba(147,197,253,${0.18 * (1 - d / maxD)})`;
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }
        }
      }
    }
    function animate() {
      ctx.clearRect(0, 0, W, H);
      particles.forEach(p => { p.update(); p.draw(); });
      drawConnections();
      requestAnimationFrame(animate);
    }
    resize();
    particles = Array.from({ length: 70 }, () => new Particle());
    animate();
    window.addEventListener('resize', resize);
  })();

});

})();