/* ============================================================
   DANAH TRAVEL — UMRAH & ZIYARAH
   Path: ./src/assets/js/umrah-packages-page.js
   ------------------------------------------------------------------
   Two sources:
     • `products`    — published Umrah packages (public read).
                       Priced server-side, so they can go to /checkout/.
     • `umrah_groups`— staff-managed departures with Nusuk permit and
                       hotel assignments. There is no Firestore rule for
                       this collection, so the read is attempted and
                       degrades silently for visitors; those rows route
                       to the reservation desk rather than a payment page.
   ============================================================ */
(function () {
    'use strict';

    function T(key, fallback) {
        if (typeof window.danahT === 'function') return window.danahT(key, fallback);
        return (fallback !== undefined) ? fallback : key;
    }
    function activeLang() {
        try {
            var stored = localStorage.getItem('danah-lang');
            if (stored === 'ar' || stored === 'en') return stored;
        } catch (_) {}
        return document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
    }

    var $ = function (id) { return document.getElementById(id); };
    var esc = function (v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    };

    var gridEl = $('umrah-grid');
    var emptyEl = $('umrah-empty');
    var msgEl = $('umrah-msg');
    var groupsSection = $('umrah-groups-section');
    var groupsGrid = $('umrah-groups-grid');

    function showMsg(text, kind) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = 'form-msg mb-4 ' + (kind === 'ok' ? 'ok' : 'bad');
        msgEl.style.display = 'block';
    }

    /* ---------- Helpers ---------- */
    function text(value, fallback) {
        if (value == null) return fallback || '';
        if (typeof value === 'string') return value;
        if (typeof value === 'object') {
            return activeLang() === 'ar'
                ? (value.ar || value.en || fallback || '')
                : (value.en || value.ar || fallback || '');
        }
        return fallback || '';
    }

    function parseNum(value) {
        if (typeof value === 'number') return isFinite(value) ? value : NaN;
        if (value == null) return NaN;
        var num = parseFloat(String(value).replace(/[^\d.]/g, ''));
        return isNaN(num) ? NaN : num;
    }

    function money(amount, currency) {
        var code = currency || T('checkout.currency', 'SAR');
        if (isNaN(amount)) return '—';
        return code + ' ' + amount.toLocaleString('en-US', { maximumFractionDigits: 0 });
    }

    function toDate(value) {
        if (!value) return null;
        if (typeof value.toDate === 'function') {
            try { return value.toDate(); } catch (_) { return null; }
        }
        var parsed = new Date(value);
        return isNaN(parsed.getTime()) ? null : parsed;
    }

    function fmtDate(date) {
        if (!date) return '—';
        try {
            return date.toLocaleDateString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                day: '2-digit', month: 'short', year: 'numeric'
            });
        } catch (_) { return date.toLocaleDateString(); }
    }

    function priceOf(data) {
        return parseNum(
            (data.pricing && data.pricing.total_SAR)
            || data.price_SAR
            || (data.price && data.price.amount)
            || (data.fromPrice && data.fromPrice.amount)
        );
    }

    function isUmrah(data) {
        var haystack = [
            String(data.type || ''),
            String(data.category || ''),
            String(data.tags || ''),
            Array.isArray(data.tags) ? data.tags.join(' ') : '',
            text(data.title, ''),
            text(data.summary, '')
        ].join(' ').toLowerCase();
        return /umrah|ziyar|makkah|madinah|hajj/.test(haystack);
    }

    /* ---------- Product card ---------- */
    function productCard(id, data) {
        var price = priceOf(data);
        var currency = (data.price && data.price.currency) || 'SAR';
        var hero = data.media && (data.media.hero || data.media.thumbnail);
        var dest = data.destination || data.location;
        var destLabel = typeof dest === 'string'
            ? dest
            : (dest ? [text(dest.city, ''), text(dest.country, '')].filter(Boolean).join(', ') : '');
        var days = data.durationDays || parseNum(data.duration);

        var payAndGo = !isNaN(price) && price > 0;

        return '' +
            '<div class="col-md-6 col-lg-4">' +
              '<article class="umrah-card">' +
                '<div class="umrah-media">' +
                  (hero
                    ? '<img src="' + esc(hero) + '" alt="' + esc(text(data.title, '')) + '" loading="lazy" onerror="this.style.display=\'none\'">'
                    : '<i class="fas fa-kaaba" aria-hidden="true"></i>') +
                '</div>' +
                '<div class="p-4 d-flex flex-column flex-grow-1" style="color:#0F172A;">' +
                  '<h3 class="h6 fw-bold mb-1" style="font-family:var(--ff-head);color:#0B1426;">' +
                    esc(text(data.title, T('umrah.packageFallback', 'Umrah package'))) +
                  '</h3>' +
                  '<p style="font-size:.82rem;color:#64748B;margin-bottom:10px;">' +
                    esc(text(data.summary || data.tagline, T('umrah.packageSummary', 'Guided Umrah journey with hotels and transport.'))) +
                  '</p>' +

                  '<div class="d-flex flex-wrap gap-2 mb-3">' +
                    '<span class="umrah-badge nusuk"><i class="fas fa-id-card-clip" aria-hidden="true"></i>' +
                      esc(T('umrah.badge.nusuk', 'Nusuk permits')) + '</span>' +
                    '<span class="umrah-badge transport"><i class="fas fa-bus" aria-hidden="true"></i>' +
                      esc(T('umrah.badge.transport', 'Transport')) + '</span>' +
                    (days
                      ? '<span class="umrah-badge date"><i class="fas fa-clock" aria-hidden="true"></i>' +
                        esc(isNaN(days) ? String(data.duration) : days + ' ' + T('pkgd.days', 'days')) + '</span>'
                      : '') +
                  '</div>' +

                  (destLabel
                    ? '<div style="font-size:.78rem;color:#64748B;margin-bottom:10px;">' +
                        '<i class="fas fa-location-dot me-1" aria-hidden="true"></i>' + esc(destLabel) + '</div>'
                    : '') +

                  '<div class="mt-auto d-flex justify-content-between align-items-end gap-2 pt-3" style="border-top:1px solid #E2E8F0;">' +
                    '<div>' +
                      '<div style="font-size:.64rem;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:#94A3B8;">' +
                        esc(T('umrah.startingFrom', 'Starting from')) + '</div>' +
                      '<div class="umrah-price">' + esc(money(price, currency)) + '</div>' +
                    '</div>' +
                    '<a href="' + (payAndGo
                        ? esc('/checkout/?cartId=' + encodeURIComponent(id) + '&collection=products')
                        : esc('/reservation/')) + '" ' +
                      'class="btn-blue" style="padding:7px 16px;font-size:.78rem;">' +
                      esc(payAndGo ? T('umrah.bookNow', 'Book now') : T('umrah.enquire', 'Enquire')) +
                    '</a>' +
                  '</div>' +
                '</div>' +
              '</article>' +
            '</div>';
    }

    /* ---------- Group card ---------- */
    function groupCard(id, data) {
        var departure = toDate(data.departureDate || data.departure);
        var pilgrims = parseNum(data.pilgrims != null ? data.pilgrims : data.pilgrimCount);
        var permits = parseNum(data.nusukPermits != null ? data.nusukPermits : data.permits);
        var makkah = data.makkahHotel || data.hotelMakkah || '';
        var madinah = data.madinahHotel || data.hotelMadinah || '';
        var transport = data.transport || data.transportManifest || '';
        var name = data.groupName || data.name || T('umrah.groupFallback', 'Umrah group');

        var hotelLabel = [makkah, madinah].filter(Boolean).join(' · ');

        return '' +
            '<div class="col-md-6 col-lg-4">' +
              '<article class="umrah-card" style="border:1px solid rgba(255,255,255,.14);">' +
                '<div class="p-4 d-flex flex-column flex-grow-1" style="color:#0F172A;">' +
                  '<div class="d-flex justify-content-between align-items-start gap-2 mb-2">' +
                    '<h3 class="h6 fw-bold mb-0" style="font-family:var(--ff-head);color:#0B1426;">' + esc(name) + '</h3>' +
                    (departure
                      ? '<span class="umrah-badge date">' + esc(fmtDate(departure)) + '</span>'
                      : '') +
                  '</div>' +

                  '<div class="d-flex flex-wrap gap-2 mb-3">' +
                    (permits > 0
                      ? '<span class="umrah-badge nusuk"><i class="fas fa-id-card-clip" aria-hidden="true"></i>' +
                        esc(T('umrah.badge.permits', 'Nusuk permits') + ': ' + permits) + '</span>'
                      : '') +
                    (transport
                      ? '<span class="umrah-badge transport"><i class="fas fa-bus" aria-hidden="true"></i>' +
                        esc(String(transport)) + '</span>'
                      : '') +
                    (hotelLabel
                      ? '<span class="umrah-badge hotel"><i class="fas fa-bed" aria-hidden="true"></i>' +
                        esc(hotelLabel) + '</span>'
                      : '') +
                  '</div>' +

                  (pilgrims > 0
                    ? '<div style="font-size:.8rem;color:#64748B;">' +
                        '<i class="fas fa-users me-1" aria-hidden="true"></i>' +
                        esc(pilgrims + ' ' + T('umrah.pilgrims', 'pilgrims')) + '</div>'
                    : '') +

                  '<div class="mt-auto pt-3" style="border-top:1px solid #E2E8F0;">' +
                    '<a href="/reservation/" class="btn-blue w-100" style="justify-content:center;padding:8px;font-size:.8rem;">' +
                      '<i class="fas fa-calendar-check me-2" aria-hidden="true"></i>' +
                      esc(T('umrah.joinGroup', 'Request a seat')) +
                    '</a>' +
                  '</div>' +
                '</div>' +
              '</article>' +
            '</div>';
    }

    /* ---------- Load ---------- */
    async function waitForDb(timeoutMs) {
        return new Promise(function (resolve) {
            var startedAt = Date.now();
            (function poll() {
                var db = window.DanahFirebase && window.DanahFirebase.db;
                if (db) return resolve(db);
                if (Date.now() - startedAt > timeoutMs) return resolve(null);
                setTimeout(poll, 80);
            })();
        });
    }

    async function load() {
        var db = await waitForDb(8000);
        if (!db) {
            if (gridEl) {
                gridEl.innerHTML = '<div class="col-12 text-center"><div class="form-msg bad" style="display:inline-block;">' +
                    esc(T('umrah.err.services', 'Packages are temporarily unavailable. Please refresh the page.')) +
                    '</div></div>';
            }
            if (emptyEl) emptyEl.style.display = 'none';
            return;
        }

        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        var cards = [];

        /* 1. Published Umrah products */
        try {
            var q = mod.query(mod.collection(db, 'products'), mod.where('status', '==', 'active'));
            var snap = await mod.getDocs(q);
            snap.forEach(function (d) {
                var data = d.data() || {};
                if (!isUmrah(data)) return;
                cards.push(productCard(d.id, data));
            });
        } catch (error) {
            console.warn('[Umrah] products read failed:', error && error.message);
        }

        if ($('umrah-packages-count')) {
            $('umrah-packages-count').textContent = cards.length + ' ' + T('umrah.found', 'packages');
        }

        if (cards.length) {
            gridEl.innerHTML = cards.join('');
            if (emptyEl) emptyEl.style.display = 'none';
        } else {
            gridEl.innerHTML = '';
            if (emptyEl) emptyEl.style.display = 'block';
        }

        /* 2. Staff-managed departures (may be denied for visitors) */
        try {
            var groupSnap = await mod.getDocs(mod.collection(db, 'umrah_groups'));
            var groupCards = [];
            groupSnap.forEach(function (d) {
                groupCards.push(groupCard(d.id, d.data() || {}));
            });

            if (groupCards.length) {
                if (groupsGrid) groupsGrid.innerHTML = groupCards.join('');
                if (groupsSection) groupsSection.style.display = 'block';
                if ($('umrah-groups-count')) {
                    $('umrah-groups-count').textContent = groupCards.length + ' ' + T('umrah.departures', 'departures');
                }
            }
        } catch (error) {
            /* Expected: no rule grants public read on umrah_groups. */
            console.debug('[Umrah] umrah_groups not publicly readable:', error && error.message);
        }

        if (typeof window.applyTranslations === 'function') window.applyTranslations(activeLang());
    }

    /* ---------- Wiring ---------- */
    window.addEventListener('danah-lang-change', function () {
        if (gridEl && gridEl.children.length) load();
    });

    load().catch(function (error) {
        console.error('[Umrah] load failed:', error);
        if (gridEl) {
            gridEl.innerHTML = '<div class="col-12 text-center"><div class="form-msg bad" style="display:inline-block;">' +
                esc(T('umrah.err.load', 'We could not load Umrah packages. Please try again shortly.')) +
                '</div></div>';
        }
    });
})();
