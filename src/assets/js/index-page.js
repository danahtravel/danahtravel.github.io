(function () {
  'use strict';
/* ============================================================
   MAIN JAVASCRIPT
   All interactive features for Danah Travel & Tourism
============================================================ */

/* ---- 7. ANIMATED STATS COUNTER -------------------------- */
const statsObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    const el  = entry.target;
    const to  = parseInt(el.dataset.to);
    const sfx = el.dataset.sfx || '';
    let cur   = 0;
    const dur = 1800; // ms
    const fps = 60;
    const step = to / (dur / (1000 / fps));

    const timer = setInterval(() => {
      cur += step;
      if (cur >= to) {
        cur = to;
        clearInterval(timer);
      }
      // Format output (K+ special case)
      if (sfx === 'K+') {
        el.textContent = cur >= 1000
          ? Math.round(cur / 1000) + 'K+'
          : Math.round(cur) + '+';
      } else {
        el.textContent = Math.round(cur) + sfx;
      }
    }, 1000 / fps);

    statsObserver.unobserve(el);
  });
}, { threshold: 0.5 });

const statNumbers = document.querySelectorAll('.stat-num[data-to]');
if (statNumbers.length) {
  statNumbers.forEach(el => statsObserver.observe(el));
}

/* ---- 8. TRIP TABS (Booking Form) ------------------------ */
const ttabElements = document.querySelectorAll('.ttab');
if (ttabElements.length) {
  ttabElements.forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.ttab').forEach(t => t.classList.remove('on'));
    tab.classList.add('on');
    // Show return date field only for Round Trip
    const returnCol = document.getElementById('return-col');
    returnCol.style.display = tab.dataset.tab === 'round' ? '' : 'none';
  });
});
}

/* ---- 9. BOOKING FORM VALIDATION ------------------------- */
const bookingForm = document.getElementById('booking-form');
if (bookingForm) {
  bookingForm.addEventListener('submit', e => {
  e.preventDefault();
  const from = document.getElementById('bf-from');
  const to   = document.getElementById('bf-to');
  const dep  = document.getElementById('bf-dep');
  const msg  = document.getElementById('book-msg');
  let valid  = true;

  [from, to, dep].forEach(field => {
    const ok = field.value.trim().length > 0;
    field.classList.toggle('ok',  ok);
    field.classList.toggle('bad', !ok);
    if (!ok) valid = false;
  });

  if (valid) {
    msg.className = 'form-msg ok';
    msg.innerHTML = '<i class="fas fa-check-circle me-2"></i>Search request submitted! Our team will contact you with the best available fares shortly.';
  } else {
    msg.className = 'form-msg bad';
    msg.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i>Please fill in all required fields before searching.';
  }
  msg.style.display = 'block';
});
}

/* ---- 10. IMAGE LIGHTBOX --------------------------------- */
/* ---- 10. IMAGE LIGHTBOX --------------------------------- */
const lightboxEl = document.getElementById('lightbox');
if (lightboxEl) {
  const lbImg   = document.getElementById('lb-img');
  const lbSrcs  = Array.from(document.querySelectorAll('.gal-item img'));
  let   lbIdx   = 0;

  function openLightbox(idx) {
    lbIdx      = idx;
    lbImg.src  = lbSrcs[idx].src;
    lbImg.alt  = lbSrcs[idx].alt;
    lightboxEl.classList.add('on');
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    lightboxEl.classList.remove('on');
    document.body.style.overflow = '';
  }

  document.querySelectorAll('.gal-item').forEach((item, idx) => {
    item.addEventListener('click', () => openLightbox(idx));
  });

  document.getElementById('lb-close').addEventListener('click', closeLightbox);

  document.getElementById('lb-prev').addEventListener('click', () => {
    lbIdx = (lbIdx - 1 + lbSrcs.length) % lbSrcs.length;
    lbImg.src = lbSrcs[lbIdx].src;
    lbImg.alt = lbSrcs[lbIdx].alt;
  });

  document.getElementById('lb-next').addEventListener('click', () => {
    lbIdx = (lbIdx + 1) % lbSrcs.length;
    lbImg.src = lbSrcs[lbIdx].src;
    lbImg.alt = lbSrcs[lbIdx].alt;
  });

  // Close on backdrop click
  lightboxEl.addEventListener('click', e => {
    if (e.target === lightboxEl) closeLightbox();
  });

  // Keyboard navigation
  document.addEventListener('keydown', e => {
    if (!lightboxEl.classList.contains('on')) return;
    if (e.key === 'Escape')     closeLightbox();
    if (e.key === 'ArrowLeft')  document.getElementById('lb-prev').click();
    if (e.key === 'ArrowRight') document.getElementById('lb-next').click();
  });
}
/* ---- 11. TESTIMONIAL SLIDER ----------------------------- */
const tTrack = document.querySelector('.ttrack');
const tDots = document.querySelectorAll('.s-dot');
const tSlides = document.querySelectorAll('.tslide');
if (tTrack && tDots.length && tSlides.length) {
  let tIdx = 0;
  const tSlideCount = tSlides.length;
  // ... slider code


function goToSlide(idx) {
  tIdx = ((idx % tSlideCount) + tSlideCount) % tSlideCount;
  tTrack.style.transform = `translateX(-${tIdx * 100}%)`;
  tDots.forEach((dot, i) => dot.classList.toggle('on', i === tIdx));
}

const prevBtn = document.getElementById('t-prev');
const nextBtn = document.getElementById('t-next');
if (prevBtn) prevBtn.addEventListener('click', () => goToSlide(tIdx - 1));
if (nextBtn) nextBtn.addEventListener('click', () => goToSlide(tIdx + 1));
if (tDots.length) {
  tDots.forEach((dot, i) => dot.addEventListener('click', () => goToSlide(i)));
}

// Auto-advance every 5 seconds, pause on hover
let tAutoPlay = setInterval(() => goToSlide(tIdx + 1), 5000);
const tsliderEl = document.querySelector('.tslider');
tsliderEl.addEventListener('mouseenter', () => clearInterval(tAutoPlay));
tsliderEl.addEventListener('mouseleave', () => {
  tAutoPlay = setInterval(() => goToSlide(tIdx + 1), 5000);
});
}
/* ---- 12. FAQ ACCORDION ---------------------------------- */
const faqQuestions = document.querySelectorAll('.faq-q');
if (faqQuestions.length) {
  faqQuestions.forEach(question => {
  question.addEventListener('click', () => {
    const faqEl   = question.parentElement;
    const answer  = faqEl.querySelector('.faq-a');
    const isOpen  = faqEl.classList.contains('open');

    // Close all open FAQs
    document.querySelectorAll('.faq.open').forEach(openFaq => {
      openFaq.classList.remove('open');
      openFaq.querySelector('.faq-a').style.maxHeight = '0';
    });

    // Toggle the clicked one
    if (!isOpen) {
      faqEl.classList.add('open');
      answer.style.maxHeight = answer.scrollHeight + 'px';
    }
  });
});
}
/* ---- 13. REAL RESERVATION FORM (Firestore) --------------- */
(function () {
    const form = document.getElementById('reservation-form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('btn-submit-reservation');
        const msgBox = document.getElementById('res-msg');
        if (!btn || !msgBox) return;
        const origText = btn.innerHTML;

        // collect values
        const fullName = form.querySelector('[data-i18n-placeholder="reservation.fullName_placeholder"]')?.value.trim();
        const phone = form.querySelector('[data-i18n-placeholder="reservation.phone_placeholder"]')?.value.trim();
        const email = form.querySelector('[data-i18n-placeholder="reservation.email_placeholder"]')?.value.trim();
        const destination = form.querySelector('[data-i18n-placeholder="reservation.destination_placeholder"]')?.value.trim();
        const travelDate = form.querySelector('input[type="date"]')?.value;
        const travellers = form.querySelector('select[required]')?.value;
        const packageType = form.querySelectorAll('select')[1]?.value;
        const budget = form.querySelectorAll('select')[2]?.value;
        const notes = form.querySelector('textarea')?.value.trim();

        if (!fullName || !phone || !email || !destination || !travelDate || !travellers) {
            msgBox.className = 'form-msg bad';
            msgBox.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i> Please fill in all required fields.';
            msgBox.style.display = 'block';
            return;
        }

        if (!window.DanahFirebase || !window.DanahFirebase.db) {
            msgBox.className = 'form-msg bad';
            msgBox.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i> Service not ready. Please refresh.';
            msgBox.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting…';
        msgBox.style.display = 'none';

        try {
            const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
            const db = window.DanahFirebase.db;
            const user = window.DanahFirebase.auth?.currentUser;

            await addDoc(collection(db, "reservation_requests"), {
                uid: user ? user.uid : null,
                fullName,
                phone,
                email,
                destination,
                travelDate,
                travellers,
                packageType,
                budget,
                notes,
                status: 'new',
                createdAt: serverTimestamp()
            });

            msgBox.className = 'form-msg ok';
            msgBox.innerHTML = '<i class="fas fa-check-circle me-2"></i> Reservation submitted! A Danah consultant will call you within 2 hours.';
            msgBox.style.display = 'block';
            form.reset();
            form.querySelectorAll('.form-control').forEach(f => f.classList.remove('ok', 'bad'));

            if (window.logActivity && user) {
                window.logActivity(user.uid, 'Submitted a reservation request', 'fa-calendar-check');
            }
        } catch (err) {
            console.error('Reservation save failed:', err);
            msgBox.className = 'form-msg bad';
            msgBox.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i> Submission failed. Please try again.';
            msgBox.style.display = 'block';
        } finally {
            btn.disabled = false;
            btn.innerHTML = origText;
        }
    });
})();

/* ---- 14. REAL CONTACT FORM (Firestore) -------------------- */
(function () {
    const form = document.getElementById('contact-form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('btn-send-contact');
        const msgBox = document.getElementById('contact-msg');
        if (!btn || !msgBox) return;
        const origText = btn.innerHTML;

        const name = form.querySelector('[data-i18n-placeholder="contact.yourName_placeholder"]')?.value.trim();
        const email = form.querySelector('[data-i18n-placeholder="contact.yourEmail_placeholder"]')?.value.trim();
        const phone = form.querySelector('[data-i18n-placeholder="contact.yourPhone_placeholder"]')?.value.trim();
        const subject = form.querySelector('select')?.value;
        const message = form.querySelector('textarea')?.value.trim();

        if (!name || !email || !subject || !message) {
            msgBox.className = 'form-msg bad';
            msgBox.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i> Please fill in all required fields.';
            msgBox.style.display = 'block';
            return;
        }

        if (!window.DanahFirebase || !window.DanahFirebase.db) {
            msgBox.className = 'form-msg bad';
            msgBox.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i> Service not ready. Please refresh.';
            msgBox.style.display = 'block';
            return;
        }

        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending…';
        msgBox.style.display = 'none';

        try {
            const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
            const db = window.DanahFirebase.db;
            const user = window.DanahFirebase.auth?.currentUser;

            await addDoc(collection(db, "contact_messages"), {
                uid: user ? user.uid : null,
                name,
                email,
                phone,
                subject,
                message,
                createdAt: serverTimestamp()
            });

            msgBox.className = 'form-msg ok';
            msgBox.innerHTML = '<i class="fas fa-check-circle me-2"></i> Message sent! We\'ll respond within 2–4 hours.';
            msgBox.style.display = 'block';
            form.reset();
            form.querySelectorAll('.form-control').forEach(f => f.classList.remove('ok', 'bad'));
        } catch (err) {
            console.error('Contact save failed:', err);
            msgBox.className = 'form-msg bad';
            msgBox.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i> Message failed. Please try again.';
            msgBox.style.display = 'block';
        } finally {
            btn.disabled = false;
            btn.innerHTML = origText;
        }
    });
})();

/* ---- 15. POINTS PROMO BANNER (dynamic) -------------------- */
(function () {
    const msgEl = document.getElementById('points-promo-msg');
    if (!msgEl) return;

    const check = setInterval(async () => {
        const user = window.DanahFirebase?.auth?.currentUser;
        if (!user) {
            clearInterval(check);
            return; // guest – leave default message
        }
        try {
            const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
            const db = window.DanahFirebase.db;
            const snap = await getDoc(doc(db, "users", user.uid));
            if (snap.exists()) {
                const points = snap.data().danahPoints || 0;
                msgEl.innerHTML = `You have <strong>${points.toLocaleString()}</strong> Danah Points — redeem them now!`;
            }
        } catch (e) {}
        clearInterval(check);
    }, 300);
})();

/* ---- 16. HERO CANVAS — PARTICLE CONSTELLATION ----------- */
(function initHeroCanvas() {
  const canvas = document.getElementById('hero-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let W, H, particles;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  class Particle {
    constructor() { this.reset(true); }

    reset(initial = false) {
      this.x     = Math.random() * W;
      this.y     = initial ? Math.random() * H : Math.random() * H;
      this.r     = Math.random() * 1.8 + 0.4;
      this.vx    = (Math.random() - 0.5) * 0.35;
      this.vy    = (Math.random() - 0.5) * 0.35;
      this.alpha = Math.random() * 0.55 + 0.15;
    }

    update() {
      this.x += this.vx;
      this.y += this.vy;
      if (this.x < 0 || this.x > W || this.y < 0 || this.y > H) this.reset();
    }

    draw() {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(147,197,253,${this.alpha})`;
      ctx.fill();
    }
  }

  function init() {
    resize();
    particles = Array.from({ length: 130 }, () => new Particle());
  }

  function drawConnections() {
    const len  = particles.length;
    const maxD = 110;
    for (let i = 0; i < len; i++) {
      for (let j = i + 1; j < len; j++) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const d  = Math.sqrt(dx * dx + dy * dy);
        if (d < maxD) {
          ctx.beginPath();
          ctx.moveTo(particles[i].x, particles[i].y);
          ctx.lineTo(particles[j].x, particles[j].y);
          ctx.strokeStyle = `rgba(147,197,253,${0.18 * (1 - d / maxD)})`;
          ctx.lineWidth   = 0.6;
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

  init();
  animate();
  window.addEventListener('resize', () => { resize(); });
})();

/* ---- 17. PARALLAX CTA BAND ------------------------------ */
window.addEventListener('scroll', () => {
  const ctaBand = document.getElementById('cta-band');
  if (!ctaBand) return;
  const rect   = ctaBand.getBoundingClientRect();
  const offset = -rect.top * 0.3;
  ctaBand.style.backgroundPositionY = `calc(50% + ${offset}px)`;
});

/* ---- 18. LIVE HERO BOOKING TICKER ----------------------- */
(function initLiveBookings() {
  const card = document.getElementById('live-flight-card');
  if (!card) return;

  // DOM Pointers
  const ui = {
    route: document.getElementById('lf-route'),
    airline: document.getElementById('lf-airline'),
    status: document.getElementById('lf-status'),
    time: document.getElementById('lf-time'),
    dur: document.getElementById('lf-duration'),
    date: document.getElementById('lf-date'),
    icon: document.getElementById('lf-icon')
  };

  // Live Feed Database (Includes EN/AR variants for your i18n engine)
  const feed = [
    // 1. Flight
    {
      en: { route: "Riyadh → Dubai", flight: "Emirates · EK 802", status: "Just Booked!", time: "08:45 AM", dur: "1h 50m", date: "Today" },
      ar: { route: "الرياض ← دبي", flight: "طيران الإمارات · EK 802", status: "حُجز للتو!", time: "٠٨:٤٥ ص", dur: "١ س ٥٠ د", date: "اليوم" },
      color: "var(--blue)", bg: "rgba(59,130,246,.1)", icon: "fa-ticket-alt"
    },
    // 2. Flight
    {
      en: { route: "Jeddah → London", flight: "Saudia · SV 109", status: "Confirmed", time: "01:20 PM", dur: "6h 15m", date: "Tomorrow" },
      ar: { route: "جدة ← لندن", flight: "الخطوط السعودية · SV 109", status: "مؤكد", time: "٠١:٢٠ م", dur: "٦ س ١٥ د", date: "غداً" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-check-circle"
    },
    // 3. Flight
    {
      en: { route: "Dammam → Maldives", flight: "Qatar Airways · QR 045", status: "Processing", time: "03:15 AM", dur: "7h 45m", date: "Next Week" },
      ar: { route: "الدمام ← المالديف", flight: "الخطوط القطريّة · QR 045", status: "جاري المعالجة", time: "٠٣:١٥ ص", dur: "٧ س ٤٥ د", date: "الأسبوع القادم" },
      color: "var(--amber)", bg: "rgba(245,158,11,.1)", icon: "fa-hourglass-half"
    },
    // 4. Flight
    {
      en: { route: "Riyadh → Istanbul", flight: "Turkish Airlines · TK 145", status: "Just Booked!", time: "11:30 PM", dur: "4h 10m", date: "Today" },
      ar: { route: "الرياض ← إسطنبول", flight: "الخطوط التركية · TK 145", status: "حُجز للتو!", time: "١١:٣٠ م", dur: "٤ س ١٠ د", date: "اليوم" },
      color: "var(--blue)", bg: "rgba(59,130,246,.1)", icon: "fa-ticket-alt"
    },
    // 5. Visa
    {
      en: { route: "Schengen Visa", flight: "France · Tourist", status: "Approved", time: "10:00 AM", dur: "15 Days", date: "Today" },
      ar: { route: "تأشيرة شنغن", flight: "فرنسا · سياحية", status: "مقبول", time: "١٠:٠٠ ص", dur: "١٥ يوم", date: "اليوم" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-passport"
    },
    // 6. Flight
    {
      en: { route: "Riyadh → Paris", flight: "Saudia · SV 143", status: "Confirmed", time: "09:30 AM", dur: "6h 20m", date: "Next Week" },
      ar: { route: "الرياض ← باريس", flight: "الخطوط السعودية · SV 143", status: "مؤكد", time: "٠٩:٣٠ ص", dur: "٦ س ٢٠ د", date: "الأسبوع القادم" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-check-circle"
    },
    // 7. Flight
    {
      en: { route: "Jeddah → Cairo", flight: "EgyptAir · MS 664", status: "Just Booked!", time: "04:15 PM", dur: "2h 10m", date: "Today" },
      ar: { route: "جدة ← القاهرة", flight: "مصر للطيران · MS 664", status: "حُجز للتو!", time: "٠٤:١٥ م", dur: "٢ س ١٠ د", date: "اليوم" },
      color: "var(--blue)", bg: "rgba(59,130,246,.1)", icon: "fa-ticket-alt"
    },
    // 8. Visa
    {
      en: { route: "UK EVW Visa", flight: "United Kingdom · Tourist", status: "Approved", time: "11:20 AM", dur: "6 Months", date: "Today" },
      ar: { route: "إعفاء التأشيرة البريطانية", flight: "المملكة المتحدة · سياحية", status: "مقبول", time: "١١:٢٠ ص", dur: "٦ أشهر", date: "اليوم" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-passport"
    },
    // 9. Hotel
    {
      en: { route: "Hotel Booking", flight: "Marriott Resort · Dubai", status: "Confirmed", time: "02:00 PM", dur: "4 Nights", date: "Tomorrow" },
      ar: { route: "حجز فندقي", flight: "منتجع ماريوت · دبي", status: "مؤكد", time: "٠٢:٠٠ م", dur: "٤ ليالي", date: "غداً" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-bed"
    },
    // 10. Flight
    {
      en: { route: "Riyadh → New York", flight: "Qatar Airways · QR 701", status: "Processing", time: "10:00 PM", dur: "14h 30m", date: "Next Month" },
      ar: { route: "الرياض ← نيويورك", flight: "الخطوط القطريّة · QR 701", status: "جاري المعالجة", time: "١٠:٠٠ م", dur: "١٤ س ٣٠ د", date: "الشهر القادم" },
      color: "var(--amber)", bg: "rgba(245,158,11,.1)", icon: "fa-hourglass-half"
    },
    // 11. Package
    {
      en: { route: "Honeymoon Package", flight: "Bali, Indonesia · 5-Star", status: "Just Booked!", time: "05:30 PM", dur: "7 Days", date: "Today" },
      ar: { route: "باقة شهر العسل", flight: "بالي، إندونيسيا · 5 نجوم", status: "حُجز للتو!", time: "٠٥:٣٠ م", dur: "٧ أيام", date: "اليوم" },
      color: "var(--blue)", bg: "rgba(59,130,246,.1)", icon: "fa-suitcase-rolling"
    },
    // 12. Flight
    {
      en: { route: "Dammam → Bangkok", flight: "Emirates · EK 384", status: "Confirmed", time: "07:45 AM", dur: "8h 15m", date: "Tomorrow" },
      ar: { route: "الدمام ← بانكوك", flight: "طيران الإمارات · EK 384", status: "مؤكد", time: "٠٧:٤٥ ص", dur: "٨ س ١٥ د", date: "غداً" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-check-circle"
    },
    // 13. Visa
    {
      en: { route: "US B1/B2 Visa", flight: "United States · Business", status: "Interview Set", time: "09:00 AM", dur: "5 Years", date: "Next Week" },
      ar: { route: "تأشيرة أمريكا B1/B2", flight: "الولايات المتحدة · أعمال", status: "تم تحديد المقابلة", time: "٠٩:٠٠ ص", dur: "٥ سنوات", date: "الأسبوع القادم" },
      color: "var(--amber)", bg: "rgba(245,158,11,.1)", icon: "fa-calendar-check"
    },
    // 14. Flight
    {
      en: { route: "Riyadh → Doha", flight: "Flynas · XY 211", status: "Just Booked!", time: "01:10 PM", dur: "1h 20m", date: "Today" },
      ar: { route: "الرياض ← الدوحة", flight: "طيران ناس · XY 211", status: "حُجز للتو!", time: "٠١:١٠ م", dur: "١ س ٢٠ د", date: "اليوم" },
      color: "var(--blue)", bg: "rgba(59,130,246,.1)", icon: "fa-ticket-alt"
    },
    // 15. Corporate
    {
      en: { route: "Corporate Retreat", flight: "Amman, Jordan · VIP", status: "Confirmed", time: "11:00 AM", dur: "3 Days", date: "Next Week" },
      ar: { route: "رحلة شركات", flight: "عمّان، الأردن · كبار الشخصيات", status: "مؤكد", time: "١١:٠٠ ص", dur: "٣ أيام", date: "الأسبوع القادم" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-user-tie"
    },
    // 16. Flight
    {
      en: { route: "Jeddah → Kuala Lumpur", flight: "Saudia · SV 834", status: "Processing", time: "02:40 AM", dur: "9h 10m", date: "Next Month" },
      ar: { route: "جدة ← كوالالمبور", flight: "الخطوط السعودية · SV 834", status: "جاري المعالجة", time: "٠٢:٤٠ ص", dur: "٩ س ١٠ د", date: "الشهر القادم" },
      color: "var(--amber)", bg: "rgba(245,158,11,.1)", icon: "fa-hourglass-half"
    },
    // 17. Visa
    {
      en: { route: "Japan eVisa", flight: "Japan · Tourist", status: "Approved", time: "03:20 PM", dur: "30 Days", date: "Today" },
      ar: { route: "تأشيرة اليابان الإلكترونية", flight: "اليابان · سياحية", status: "مقبول", time: "٠٣:٢٠ م", dur: "٣٠ يوم", date: "اليوم" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-passport"
    },
    // 18. Flight
    {
      en: { route: "Riyadh → Rome", flight: "Wizz Air · W4 610", status: "Just Booked!", time: "06:15 PM", dur: "5h 40m", date: "Today" },
      ar: { route: "الرياض ← روما", flight: "ويز إير · W4 610", status: "حُجز للتو!", time: "٠٦:١٥ م", dur: "٥ س ٤٠ د", date: "اليوم" },
      color: "var(--blue)", bg: "rgba(59,130,246,.1)", icon: "fa-ticket-alt"
    },
    // 19. Package
    {
      en: { route: "Cruise Package", flight: "Mediterranean · MSC", status: "Processing", time: "12:00 PM", dur: "10 Days", date: "October" },
      ar: { route: "رحلة كروز بحرية", flight: "البحر المتوسط · MSC", status: "جاري المعالجة", time: "١٢:٠٠ م", dur: "١٠ أيام", date: "أكتوبر" },
      color: "var(--amber)", bg: "rgba(245,158,11,.1)", icon: "fa-ship"
    },
    // 20. Flight
    {
      en: { route: "Riyadh → Geneva", flight: "Saudia · SV 237", status: "Confirmed", time: "08:50 AM", dur: "6h 05m", date: "Tomorrow" },
      ar: { route: "الرياض ← جنيف", flight: "الخطوط السعودية · SV 237", status: "مؤكد", time: "٠٨:٥٠ ص", dur: "٦ س ٠٥ د", date: "غداً" },
      color: "var(--green)", bg: "rgba(16,185,129,.1)", icon: "fa-check-circle"
    }
  ];

  let currentIndex = 0;

  // Render function to populate DOM based on current language
  function renderCard() {
    const lang = document.documentElement.getAttribute('lang') || 'en';
    const data = feed[currentIndex];
    const text = data[lang]; // Pulls correct language object based on DOM lang attribute

    ui.route.textContent = text.route;
    ui.airline.textContent = text.flight;
    ui.status.textContent = text.status;
    ui.time.textContent = text.time;
    ui.dur.textContent = text.dur;
    ui.date.textContent = text.date;

    // Apply visual styling
    ui.icon.className = `fas ${data.icon}`;
    ui.status.style.color = data.color;
    ui.status.style.background = data.bg;
  }

  // The Rotation Engine
  setInterval(() => {
    // 1. Trigger CSS Fade Out
    card.classList.add('fade-out');

    // 2. Wait for transition to finish, swap data, fade in
    setTimeout(() => {
      currentIndex = (currentIndex + 1) % feed.length;
      renderCard();
      card.classList.remove('fade-out');
    }, 400); // 400ms exactly matches the CSS transition duration
  }, 12000); // Rotates every 12 seconds

  // Hook into Danah's existing i18n event system
  // If the user clicks Arabic/English, update the active card immediately
  window.addEventListener('danah-lang-change', renderCard);

  // Initial render to ensure safety
  renderCard();
  
  
})();

/* ---- 19. TRAVEL BUDGET ESTIMATOR ENGINE (legacy, inactive) - */
(function initCalculator() {
    const region = document.getElementById('calc-region');
    const days = document.getElementById('calc-days');
    const style = document.getElementById('calc-style');
    const result = document.getElementById('calc-result');

    if (!region || !days || !style || !result) return;

    function calculateTotal() {
        const flightBase = parseInt(region.value, 10) || 0;
        const totalDays = parseInt(days.value, 10) || 1;
        const dailyCost = parseInt(style.value, 10) || 0;

        // Base Flight + (Days * Daily Accommodation & Spending)
        const total = flightBase + (totalDays * dailyCost);
        
        // Format with commas
        result.textContent = 'SAR ' + total.toLocaleString('en-US');
    }

    // Bind real-time event listeners
    ['input', 'change'].forEach(evt => {
        region.addEventListener(evt, calculateTotal);
        days.addEventListener(evt, calculateTotal);
        style.addEventListener(evt, calculateTotal);
    });

    // Initial load
    calculateTotal();
})();

/* ---- 20. INTENT ROUTER (PRODUCT PIPELINE) --------------- */
document.querySelectorAll('.btn-book-package').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.preventDefault();

        const targetBtn = e.currentTarget;
        const pkgId = targetBtn.getAttribute('data-pkg-id');
        if (!pkgId) return;

        const user = window.DanahFirebase?.auth?.currentUser;
        const productRoomUrl = `/product_room/?id=${encodeURIComponent(pkgId)}`;

        if (!user) {
            sessionStorage.setItem('pending_package', pkgId);
            sessionStorage.setItem('return_url', productRoomUrl);
            window.location.href = '/login/?redirect=' + encodeURIComponent(productRoomUrl);
        } else {
            window.location.href = productRoomUrl;
        }
    });
});

/* ---- 21. LIVE BOOKING COUNTER (Hero) --------------------- */
(function updateBookingCounter() {
  const el = document.getElementById('hero-travellers-count');
  if (!el) return;

  async function refresh() {
    try {
      const { getCountFromServer, collection, query } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
      const db = window.DanahFirebase?.db;
      if (!db) return;
      const coll = collection(db, 'Itineraries');
      const q = query(coll, where("uid", "!=", null)); // any real booking
      const snap = await getCountFromServer(q);
      const count = snap.data().count;
      // Format with K+ suffix
      const display = count >= 1000 ? Math.round(count / 100) / 10 + 'K+' : count + '+';
      el.textContent = display;
    } catch (e) {
      console.warn('Booking counter fetch failed');
    }
  }

  // Update on load and every 5 minutes
  refresh();
  setInterval(refresh, 300000);
})();

/* ---- 22. TESTIMONIAL FORM HANDLER ------------------------ */
(function() {
  const toggleBtn = document.getElementById('btn-show-testimonial-form');
  const formCard = document.getElementById('testimonial-form-card');
  const form = document.getElementById('testimonial-form');
  if (!toggleBtn || !formCard || !form) return;

  toggleBtn.addEventListener('click', () => {
    const isHidden = formCard.style.display === 'none';
    formCard.style.display = isHidden ? 'block' : 'none';
    if (isHidden) formCard.scrollIntoView({ behavior: 'smooth' });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-submit-testimonial');
    const msgBox = document.getElementById('testimonial-msg');
    const origText = btn.innerHTML;

    const name = document.getElementById('test-name').value.trim();
    const message = document.getElementById('test-message').value.trim();
    if (!name || !message) {
      msgBox.innerHTML = 'Please fill in all fields.';
      msgBox.className = 'alert mb-3 fw-semibold small rounded-3 alert-danger';
      msgBox.style.display = 'block';
      return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting…';
    msgBox.style.display = 'none';

    try {
      const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
      const db = window.DanahFirebase.db;
      const user = window.DanahFirebase.auth?.currentUser;
      await addDoc(collection(db, "testimonials_submissions"), {
        uid: user ? user.uid : null,
        name,
        message,
        createdAt: serverTimestamp()
      });
      msgBox.innerHTML = '<i class="fas fa-check-circle me-2"></i> Thank you! Your review will be published after moderation.';
      msgBox.className = 'alert mb-3 fw-semibold small rounded-3 alert-success';
      msgBox.style.display = 'block';
      form.reset();
    } catch (err) {
      msgBox.innerHTML = '<i class="fas fa-exclamation-circle me-2"></i> Failed to submit review.';
      msgBox.className = 'alert mb-3 fw-semibold small rounded-3 alert-danger';
      msgBox.style.display = 'block';
    } finally {
      btn.disabled = false;
      btn.innerHTML = origText;
    }
  });
})();

/* ---- 23. HERO PACKAGE SEARCH ----------------------------- */
(function() {
  const form = document.getElementById('hero-package-search');
  const input = document.getElementById('hero-search-input');
  if (!form || !input) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const query = input.value.trim();
    if (query) {
      window.location.href = `/packages_pricing/?search=${encodeURIComponent(query)}`;
    } else {
      window.location.href = '/packages_pricing/';
    }
  });
})();

/* ---- 24. APP INTEREST FORM ------------------------------- */
(function() {
  const form = document.getElementById('app-interest-form');
  const input = document.getElementById('app-interest-email');
  const msg = document.getElementById('app-interest-msg');
  if (!form || !input) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      input.style.borderColor = '#EF4444';
      setTimeout(() => input.style.borderColor = '', 2000);
      return;
    }
    const btn = form.querySelector('button');
    const origText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';

    try {
      const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
      const db = window.DanahFirebase.db;
      await addDoc(collection(db, "app_interest"), {
        email,
        createdAt: serverTimestamp()
      });
      msg.textContent = 'Thank you! We will notify you.';
      msg.style.display = 'block';
      input.value = '';
    } catch (err) {
      msg.textContent = 'Something went wrong.';
      msg.style.color = '#EF4444';
      msg.style.display = 'block';
    } finally {
      btn.disabled = false;
      btn.innerHTML = origText;
      setTimeout(() => msg.style.display = 'none', 4000);
    }
  });
})();

/* ---- 25. LIVE VISITOR COUNTER (dynamic import) ----------- */
(async function() {
  const countEl = document.getElementById('live-visitor-count');
  if (!countEl) return;

  const db = window.DanahFirebase?.db;
  if (!db) return;

  const { doc, runTransaction, onDisconnect, onSnapshot, serverTimestamp, increment } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");

  const docRef = doc(db, 'stats', 'visitors');

  // Increment Safely
  try {
    const { setDoc, increment, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
    await setDoc(docRef, { 
      count: increment(1), 
      lastUpdate: serverTimestamp() 
    }, { merge: true });
  } catch (e) { console.warn('Visitor counter increment failed:', e); }

  // Listen
  onSnapshot(docRef, (snap) => {
    if (snap.exists()) {
      countEl.textContent = snap.data().count || 0;
    }
  });
})();

/* ---- 26. SEASONAL THEME ACCENTS -------------------------- */
(function() {
  const now = new Date();
  const month = now.getMonth(); // 0-11
  const day = now.getDate();
  let seasonClass = '';

  // Eid al-Fitr (approx: around 1st Shawwal – for 2026, it's around March 20. We'll use fixed ranges)
  // This is approximate; adjust yearly.
  if (month === 2 && day >= 15 && day <= 25) seasonClass = 'season-eid';
  else if (month === 6 && day >= 20 && day <= 30) seasonClass = 'season-hajj';
  else if (month >= 5 && month <= 8) seasonClass = 'season-summer';
  else if (month === 11 || month === 0) seasonClass = 'season-winter';

  if (seasonClass) {
    document.body.classList.add(seasonClass);
  }
})();

/* ---- 27. TRIP DISTANCE & FARE CALCULATOR ---------------- */
(function initFareCalculator() {
  if (window.__danahFareCalcInit) return;
  const fromSel = document.getElementById('calc-from');
  const toSel = document.getElementById('calc-to');
  if (!fromSel || !toSel) return;
  window.__danahFareCalcInit = true;

  const paxInput = document.getElementById('calc-pax');
  const cabinSel = document.getElementById('calc-cabin');
  const swapBtn = document.getElementById('calc-swap');
  const distEl = document.getElementById('calc-distance');
  const durEl = document.getElementById('calc-duration');
  const subEl = document.getElementById('calc-subtotal');
  const vatEl = document.getElementById('calc-vat');
  const totalEl = document.getElementById('calc-total');
  const flightsCta = document.getElementById('calc-cta-flights');
  const checkoutCta = document.getElementById('calc-cta-checkout');
  const routeIndex = new Map();

  function T(key, fallback) {
    return (typeof window.danahT === 'function')
      ? window.danahT(key, fallback)
      : (fallback !== undefined ? fallback : key);
  }
  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const toRad = (deg) => deg * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function money(amount) {
    const cur = T('checkout.currency', 'SAR');
    const safe = isFinite(amount) ? amount : 0;
    return cur + ' ' + safe.toLocaleString('en-US', {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
  }
  function readAirport(sel) {
    const opt = sel.options[sel.selectedIndex];
    return {
      code: sel.value,
      lat: parseFloat(opt && opt.dataset.lat),
      lon: parseFloat(opt && opt.dataset.lon)
    };
  }

  function update() {
    const a = readAirport(fromSel);
    const b = readAirport(toSel);
    const paxRaw = parseInt(paxInput && paxInput.value, 10);
    const pax = Math.min(10, Math.max(1, isNaN(paxRaw) ? 1 : paxRaw));
    const cabin = cabinSel ? cabinSel.value : 'ECONOMY';
    const flightUrl = `/flights/?from=${encodeURIComponent(a.code)}&to=${encodeURIComponent(b.code)}&pax=${pax}&cabin=${encodeURIComponent(cabin)}`;

    if (flightsCta) flightsCta.href = flightUrl;

    if (!isFinite(a.lat) || !isFinite(b.lat) || a.code === b.code) {
      if (distEl) distEl.textContent = T('farecalc.sameAirport', 'Choose two different airports');
      if (durEl) durEl.textContent = '—';
      if (subEl) subEl.textContent = '—';
      if (vatEl) vatEl.textContent = '—';
      if (totalEl) totalEl.textContent = '—';
      if (checkoutCta) checkoutCta.href = flightUrl;
      return;
    }

    const km = Math.round(haversine(a.lat, a.lon, b.lat, b.lon));
    const hours = km / 800 + 0.35;
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);

    const multOpt = cabinSel && cabinSel.options[cabinSel.selectedIndex];
    const mult = parseFloat(multOpt && multOpt.dataset.mult) || 1;
    const perPaxBase = 350 + km * 0.55;
    const subtotal = perPaxBase * mult * pax;
    const vat = subtotal * 0.15;
    const total = subtotal + vat;

    if (distEl) distEl.textContent = km.toLocaleString('en-US') + ' ' + T('room.km', 'km');
    if (durEl) {
      durEl.textContent = (h > 0 ? h + T('farecalc.hours', 'h') + ' ' : '') + m + T('farecalc.minutes', 'm');
    }
    if (subEl) subEl.textContent = money(subtotal);
    if (vatEl) vatEl.textContent = money(vat);
    if (totalEl) totalEl.textContent = money(total);

    const match = routeIndex.get(a.code + '-' + b.code);
    if (checkoutCta) {
      checkoutCta.href = match
        ? `/checkout/?cartId=${encodeURIComponent(match.id)}&collection=${encodeURIComponent(match.collection || 'inventory')}&qty=${pax}`
        : flightUrl;
    }
  }

  ['change', 'input'].forEach((evt) => {
    fromSel.addEventListener(evt, update);
    toSel.addEventListener(evt, update);
    if (paxInput) paxInput.addEventListener(evt, update);
    if (cabinSel) cabinSel.addEventListener(evt, update);
  });

  if (swapBtn) {
    swapBtn.addEventListener('click', () => {
      const tmp = fromSel.value;
      fromSel.value = toSel.value;
      toSel.value = tmp;
      update();
    });
  }

  window.addEventListener('danah-lang-change', update);

  window.__danahFareCalcSetRoutes = function (items) {
    routeIndex.clear();
    (items || []).forEach((item) => {
      const origin = item.route && item.route.origin ? item.route.origin : item.origin;
      const dest = item.route && item.route.destination ? item.route.destination : item.destinationCode;
      if (origin && dest) {
        routeIndex.set(String(origin).toUpperCase() + '-' + String(dest).toUpperCase(), {
          id: item.id,
          collection: 'inventory'
        });
      }
    });
    update();
  };

  update();
})();

/* ---- 28. LIVE CATALOG SECTIONS (Firestore) -------------- */
(function initLiveCatalogSections() {
  if (window.__danahLiveCatalogInit) return;
  const containerIds = [
    'featured-packages-grid', 'live-flight-tickets',
    'partner-airlines-strip', 'seasonal-offers-grid'
  ];
  if (!containerIds.some((id) => document.getElementById(id))) return;
  window.__danahLiveCatalogInit = true;

  const FALLBACK_AIRLINES = {
    SV: { nameEn: 'Saudia', nameAr: 'الخطوط السعودية', logo: '/media/images/logos/airlines/Logo_of_Saudia.svg' },
    RX: { nameEn: 'Riyadh Air', nameAr: 'طيران الرياض', logo: '/media/images/logos/airlines/Riyadh_Air_Logo.svg' },
    XY: { nameEn: 'Flynas', nameAr: 'طيران ناس', logo: '/media/images/logos/airlines/Flynas_Logo.svg' },
    F3: { nameEn: 'Flyadeal', nameAr: 'فلاي أديل', logo: '/media/images/logos/airlines/Flyadeal_Logo.svg' },
    EK: { nameEn: 'Emirates', nameAr: 'طيران الإمارات', logo: '/media/images/logos/airlines/Emirates_Logo.svg' },
    EY: { nameEn: 'Etihad Airways', nameAr: 'الاتحاد للطيران', logo: '/media/images/logos/airlines/Etihad-airways-logo.svg' },
    GF: { nameEn: 'Gulf Air', nameAr: 'طيران الخليج', logo: '/media/images/logos/airlines/Gulf_Air_Logo_2018.svg' },
    G9: { nameEn: 'Air Arabia', nameAr: 'العربية للطيران', logo: '/media/images/logos/airlines/Air_Arabia_Logo.svg' },
    FZ: { nameEn: 'flydubai', nameAr: 'فلاي دبي', logo: '/media/images/logos/airlines/Fly_Dubai_logo_2010_03.svg' },
    GA: { nameEn: 'Garuda Indonesia', nameAr: 'غارودا إندونيسيا', logo: '/media/images/logos/airlines/Garuda_Indonesia_Logo.svg' },
    AK: { nameEn: 'AirAsia', nameAr: 'إير آسيا', logo: '/media/images/logos/airlines/AirAsia_New_Logo.svg' },
    '6E': { nameEn: 'IndiGo', nameAr: 'إنديجو', logo: '/media/images/logos/airlines/IndiGo.svg' },
    PR: { nameEn: 'Philippine Airlines', nameAr: 'الخطوط الجوية الفلبينية', logo: '/media/images/logos/airlines/Philippine_Airlines_logo.svg' },
    CA: { nameEn: 'Air China', nameAr: 'الخطوط الجوية الصينية', logo: '/media/images/logos/airlines/Air_China_logo.svg' }
  };

  let cache = { products: [], inventory: [], airlines: [] };
  let airlineMap = {};

  function T(key, fallback) {
    return (typeof window.danahT === 'function')
      ? window.danahT(key, fallback)
      : (fallback !== undefined ? fallback : key);
  }
  function lang() {
    return document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function textVal(value) {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (typeof value === 'object') {
      return lang() === 'ar'
        ? (value.ar || value.titleAr || value.en || value.title || '')
        : (value.en || value.title || value.ar || value.titleAr || '');
    }
    return '';
  }
  function titleOf(item) {
    const isAr = lang() === 'ar';
    const primary = isAr ? (item.titleAr || item.title_ar) : (item.title || item.titleAr || item.title_ar);
    const secondary = isAr ? item.title : (item.titleAr || item.title_ar);
    return textVal(primary) || textVal(secondary) || '';
  }
  function categoryOf(item) {
    const raw = String(item.category || item.type || 'package').toLowerCase();
    if (raw.indexOf('flight') !== -1) return 'flight';
    if (raw.indexOf('hotel') !== -1) return 'hotel';
    if (raw.indexOf('umrah') !== -1) return 'umrah';
    if (raw.indexOf('offer') !== -1 || raw.indexOf('deal') !== -1) return 'offer';
    return 'package';
  }
  function isActive(item) {
    return (item.status || 'active') === 'active';
  }
  function imageOf(item) {
    return item.image || (item.media && item.media.thumbnail) || item.image_url || '/media/images/resources/resources-1.jpg';
  }
  function totalOf(item) {
    const raw = (item.pricing && item.pricing.total_SAR) != null
      ? item.pricing.total_SAR
      : (item.price_SAR != null ? item.price_SAR : (item.price && item.price.amount));
    const n = parseFloat(raw);
    return isFinite(n) ? n : 0;
  }
  function money(value) {
    return T('checkout.currency', 'SAR') + ' ' + (isFinite(value) ? value : 0).toLocaleString('en-US', {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
  }
  function airlineCodeOf(item) {
    if (item.airlineCode) return String(item.airlineCode).toUpperCase();
    if (item.carrier && item.carrier.code) return String(item.carrier.code).toUpperCase();
    const fn = (item.carrier && item.carrier.flightNumber) || item.flightNumber || '';
    const m = String(fn).match(/^([A-Z0-9]{2})/i);
    return m ? m[1].toUpperCase() : '';
  }
  function airlineLogoOf(item) {
    if (item.airlineLogo) return item.airlineLogo;
    if (item.carrier && item.carrier.logo) return item.carrier.logo;
    const code = airlineCodeOf(item);
    return (airlineMap[code] && airlineMap[code].logo) || '';
  }
  function airlineNameOf(item) {
    const code = airlineCodeOf(item);
    const reg = airlineMap[code];
    if (lang() === 'ar') {
      return item.airlineNameAr || (reg && (reg.nameAr || reg.nameEn)) || (item.carrier && item.carrier.airline) || item.airline || T('room.airlineFallback', 'Danah Partner Airline');
    }
    return item.airlineName || item.airline || (item.carrier && item.carrier.airline) || (reg && (reg.nameEn || reg.nameAr)) || T('room.airlineFallback', 'Danah Partner Airline');
  }
  function mergedAirlines(list) {
    const map = {};
    Object.keys(FALLBACK_AIRLINES).forEach((code) => {
      map[code] = Object.assign({ code: code, iata: code }, FALLBACK_AIRLINES[code]);
    });
    (list || []).forEach((a) => {
      const code = String(a.code || a.iata || a.id || '').toUpperCase();
      if (!code) return;
      map[code] = Object.assign({}, map[code] || { code: code, iata: code }, a, { code: code });
    });
    return map;
  }

  function productCard(item) {
    const cat = categoryOf(item);
    const title = esc(titleOf(item));
    const img = esc(imageOf(item));
    const dest = esc(textVal(item.destination) || textVal(item.location && item.location.country));
    const duration = esc(textVal(item.duration));
    const logo = airlineLogoOf(item);
    const airlineName = esc(airlineNameOf(item));
    const id = encodeURIComponent(item.id);

    return `
      <div class="col-md-6 col-lg-4">
        <article class="live-card">
          <div class="live-card-media">
            <img src="${img}" alt="${title}" loading="lazy" onerror="this.onerror=null;this.src='/media/images/resources/resources-1.jpg';">
            <span class="live-card-badge">${esc(T('room.cat.' + cat, cat))}</span>
            ${item.featured ? `<span class="live-card-featured">${esc(T('room.card.featured', 'Featured'))}</span>` : ''}
          </div>
          <div class="live-card-body">
            <h3 class="live-card-title">${title}</h3>
            <div class="live-card-meta">
              ${dest ? `<span><i class="fas fa-location-dot me-1"></i>${dest}</span>` : ''}
              ${duration ? `<span><i class="fas fa-clock me-1"></i>${duration}</span>` : ''}
            </div>
            ${logo ? `<div class="live-airline-badge"><img src="${esc(logo)}" alt="${airlineName}" loading="lazy" onerror="this.style.display='none'"><span>${airlineName}</span></div>` : ''}
            <div class="live-card-price">
              <span class="live-price">${esc(money(totalOf(item)))}</span>
              <div class="live-vat-note">${esc(T('room.card.vatIncluded', 'Incl. 15% VAT'))}</div>
            </div>
            <div class="live-btn-row">
              <a href="/package_details/?id=${id}" class="btn-outline">${esc(T('room.card.details', 'View Details'))}</a>
              <a href="/checkout/?cartId=${id}&collection=products" class="btn-blue">${esc(T('room.card.book', 'Book Now'))}</a>
            </div>
          </div>
        </article>
      </div>`;
  }

  function flightCard(item) {
    const title = esc(titleOf(item));
    const img = esc(imageOf(item));
    const origin = esc((item.route && item.route.origin) || item.origin || '');
    const destCode = esc((item.route && item.route.destination) || item.destinationCode || '');
    const destName = esc(textVal(item.destination) || destCode);
    const duration = esc(textVal(item.duration));
    const airlineName = esc(airlineNameOf(item));
    const logo = airlineLogoOf(item);
    const code = esc(airlineCodeOf(item));
    const flightNo = esc((item.carrier && item.carrier.flightNumber) || item.flightNumber || '');
    const id = encodeURIComponent(item.id);
    const routeLabel = origin && destCode ? `${origin} → ${destCode}` : destName;

    return `
      <div class="col-md-6 col-lg-4">
        <article class="live-card">
          <div class="live-card-media">
            <img src="${img}" alt="${title}" loading="lazy" onerror="this.onerror=null;this.src='/media/images/resources/resources-1.jpg';">
            <span class="live-card-badge">${esc(T('room.cat.flight', 'Flights'))}</span>
            ${item.featured ? `<span class="live-card-featured">${esc(T('room.card.featured', 'Featured'))}</span>` : ''}
          </div>
          <div class="live-card-body">
            <div class="d-flex align-items-center justify-content-between gap-2">
              <div class="live-airline-badge">
                ${logo ? `<img src="${esc(logo)}" alt="${airlineName}" loading="lazy" onerror="this.style.display='none'">` : ''}
                <span>${airlineName}${code ? ' · ' + code : ''}</span>
              </div>
              ${flightNo ? `<span style="font-size:.7rem;color:var(--text-muted);font-weight:700;">${flightNo}</span>` : ''}
            </div>
            <h3 class="live-card-title">${routeLabel}</h3>
            <div class="live-card-meta">
              ${destName ? `<span><i class="fas fa-location-dot me-1"></i>${destName}</span>` : ''}
              ${duration ? `<span><i class="fas fa-clock me-1"></i>${duration}</span>` : ''}
            </div>
            <div class="live-card-price">
              <span class="live-price">${esc(money(totalOf(item)))}</span>
              <div class="live-vat-note">${esc(T('room.card.vatIncluded', 'Incl. 15% VAT'))}</div>
            </div>
            <div class="live-btn-row">
              <a href="/package_details/?id=${id}&collection=inventory" class="btn-outline">${esc(T('room.card.details', 'View Details'))}</a>
              <a href="/checkout/?cartId=${id}&collection=inventory" class="btn-blue">${esc(T('room.card.book', 'Book Now'))}</a>
            </div>
          </div>
        </article>
      </div>`;
  }

  function renderFeatured() {
    const box = document.getElementById('featured-packages-grid');
    if (!box) return;
    const active = cache.products.filter(isActive);
    let items = active.filter((p) => p.featured === true || p.featured === 'true');
    if (!items.length) items = active.filter((p) => categoryOf(p) !== 'flight');
    items = items.slice(0, 6);
    box.innerHTML = items.length
      ? items.map(productCard).join('')
      : `<div class="col-12"><div class="live-empty">${esc(T('home.live.featured.empty', 'No featured packages are published yet. Explore the full catalog.'))}</div></div>`;
  }

  function renderFlights() {
    const box = document.getElementById('live-flight-tickets');
    if (!box) return;
    const items = cache.inventory.filter(isActive).filter((item) => categoryOf(item) === 'flight');
    items.sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || totalOf(a) - totalOf(b));
    const visible = items.slice(0, 6);
    box.innerHTML = visible.length
      ? visible.map(flightCard).join('')
      : `<div class="col-12"><div class="live-empty">${esc(T('home.live.flights.empty', 'No flight tickets are published yet. Explore the Product Room.'))}</div></div>`;
  }

  function renderAirlines() {
    const box = document.getElementById('partner-airlines-strip');
    if (!box) return;
    const live = (cache.airlines || []).filter((a) => a && a.active !== false);
    let source;
    if (live.length) {
      source = live.map((a) => {
        const code = String(a.code || a.iata || a.id || '').toUpperCase();
        const reg = airlineMap[code] || {};
        return {
          code: code,
          nameEn: a.nameEn || reg.nameEn || code,
          nameAr: a.nameAr || reg.nameAr || a.nameEn || code,
          logo: a.logo || reg.logo || ''
        };
      }).filter((a) => a.logo);
    } else {
      source = Object.keys(FALLBACK_AIRLINES).map((code) => Object.assign({ code: code }, FALLBACK_AIRLINES[code]));
    }
    if (!source.length) {
      box.innerHTML = `<div class="live-empty" style="width:100%;">${esc(T('home.live.airlines.empty', 'No partner airlines are published yet.'))}</div>`;
      return;
    }
    box.innerHTML = source.map((a) => {
      const name = lang() === 'ar' ? (a.nameAr || a.nameEn) : (a.nameEn || a.nameAr);
      return `<div class="live-airline-chip" title="${esc(name)}">
        <img src="${esc(a.logo)}" alt="${esc(name)}" loading="lazy" onerror="this.style.display='none'">
        <span>${esc(name)}</span>
      </div>`;
    }).join('');
  }

  function renderOffers() {
    const box = document.getElementById('seasonal-offers-grid');
    if (!box) return;
    const items = cache.products.filter(isActive).filter((p) => categoryOf(p) === 'offer').slice(0, 4);
    box.innerHTML = items.length
      ? items.map(productCard).join('')
      : `<div class="col-12"><div class="live-empty">${esc(T('home.live.offers.empty', 'Seasonal offers will appear here as soon as they are published.'))}</div></div>`;
  }

  function renderAll() {
    renderFeatured();
    renderAirlines();
    renderFlights();
    renderOffers();
  }

  function waitForDb(timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      (function poll() {
        const db = window.DanahFirebase && window.DanahFirebase.db;
        if (db) return resolve(db);
        if (Date.now() - started > timeoutMs) return resolve(null);
        setTimeout(poll, 120);
      })();
    });
  }

  async function load() {
    const db = await waitForDb(8000);
    if (!db) {
      airlineMap = mergedAirlines([]);
      renderAll();
      return;
    }
    try {
      const mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
      const readCollection = async (name) => {
        try {
          const snap = await mod.getDocs(mod.collection(db, name));
          const rows = [];
          snap.forEach((d) => rows.push(Object.assign({ id: d.id }, d.data())));
          return rows;
        } catch (err) {
          console.warn('[LiveCatalog] Could not read ' + name, err);
          return [];
        }
      };
      const results = await Promise.all([
        readCollection('products'),
        readCollection('inventory'),
        readCollection('airlines')
      ]);
      cache.products = results[0];
      cache.inventory = results[1];
      cache.airlines = results[2];
      airlineMap = mergedAirlines(cache.airlines);
      renderAll();
      if (typeof window.__danahFareCalcSetRoutes === 'function') {
        window.__danahFareCalcSetRoutes(cache.inventory);
      }
    } catch (err) {
      console.error('[LiveCatalog] Failed to load catalog:', err);
      airlineMap = mergedAirlines([]);
      renderAll();
    }
  }

  window.addEventListener('danah-lang-change', () => {
    if (cache.products.length || cache.inventory.length || cache.airlines.length) {
      renderAll();
    }
  });

  load();
})();

})();