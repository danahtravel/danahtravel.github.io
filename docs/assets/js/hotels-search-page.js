/* ============================================================
   DANAH TRAVEL — HOTELS CATALOGUE & FILTERS
   Path: ./src/assets/js/hotels-search-page.js
   ------------------------------------------------------------------
   Merges two publicly readable sources:
     • `hotels`   — inventory records (name, city, district,
                    pricePerNight, rating, coordinates) written by
                    /admin/hotel_reservation_admin/
     • `products` — bookable hotel products (type 'hotel') that carry
                    server-validated `pricing.total_SAR`

   Only product-backed rows can go straight to /checkout/, because
   the payments route re-prices from `pricing.total_SAR`. Inventory
   rows have no such price, so they route to the reservation desk
   instead of a checkout that would reject them.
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

    var gridEl = $('hotels-grid');
    var msgEl = $('hotels-msg');
    var emptyEl = $('hotels-empty');
    var countEl = $('hotels-count');

    var state = { rows: [], city: '', stars: 0, maxPrice: 0 };

    function showMsg(text, kind) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = 'form-msg mb-4 ' + (kind === 'ok' ? 'ok' : 'bad');
        msgEl.style.display = 'block';
    }
    function hideMsg() { if (msgEl) msgEl.style.display = 'none'; }

    /* ---------- Parsing ---------- */
    function parseNum(value) {
        if (typeof value === 'number') return isFinite(value) ? value : NaN;
        if (value == null) return NaN;
        var cleaned = String(value).replace(/[^\d.]/g, '');
        var num = parseFloat(cleaned);
        return isNaN(num) ? NaN : num;
    }

    function starsOf(value) {
        var n = parseNum(value);
        if (isNaN(n)) return 0;
        return Math.max(0, Math.min(5, Math.round(n)));
    }

    function money(amount, currency) {
        var code = currency || T('checkout.currency', 'SAR');
        if (isNaN(amount)) return '—';
        return code + ' ' + amount.toLocaleString('en-US', { maximumFractionDigits: 0 });
    }

    function productPrice(data) {
        var raw = (data.pricing && data.pricing.total_SAR)
            || data.price_SAR
            || (data.price && data.price.amount)
            || (data.fromPrice && data.fromPrice.amount);
        return parseNum(raw);
    }

    function localized(obj, fallback) {
        if (obj == null) return fallback || '';
        if (typeof obj === 'string') return obj;
        if (typeof obj === 'object') {
            return activeLang() === 'ar'
                ? (obj.ar || obj.en || fallback || '')
                : (obj.en || obj.ar || fallback || '');
        }
        return fallback || '';
    }

    /* ---------- Normalise both sources ---------- */
    function fromHotelDoc(id, data) {
        var price = parseNum(data.pricePerNight);
        var city = data.city || '';
        var district = data.district || '';
        return {
            id: id,
            source: 'hotel',
            name: data.name || T('hotels.unnamed', 'Hotel'),
            city: city,
            district: district,
            stars: starsOf(data.rating),
            price: price,
            currency: 'SAR',
            image: data.image || data.photo || '',
            bookable: false,
            href: '/reservation/' + (city ? '?city=' + encodeURIComponent(city) : '')
        };
    }

    function fromProductDoc(id, data) {
        var price = productPrice(data);
        var location = data.location || {};
        var city = (typeof location === 'string' ? location : (location.city || location.country)) || '';
        var starSource = (data.stars != null) ? data.stars : (data.rating && data.rating.score);
        return {
            id: id,
            source: 'product',
            name: localized(data.title, T('hotels.unnamed', 'Hotel')),
            city: city,
            district: localized(data.summary, ''),
            stars: starsOf(starSource),
            price: price,
            currency: (data.price && data.price.currency) || 'SAR',
            image: (data.media && data.media.thumbnail) || '',
            bookable: true,
            href: '/checkout/?cartId=' + encodeURIComponent(id) + '&collection=products'
        };
    }

    function isHotelProduct(data) {
        var type = String(data.type || '').toLowerCase();
        if (type.indexOf('hotel') !== -1 || type.indexOf('stay') !== -1) return true;
        var tags = Array.isArray(data.tags) ? data.tags.join(' ') : String(data.tags || '');
        return /hotel|stay|resort/i.test(tags);
    }

    /* ---------- Data load ---------- */
    async function load() {
        hideMsg();
        var db = (window.DanahFirebase && window.DanahFirebase.db) || null;

        if (!db) {
            // The bridge is a module script; poll briefly before giving up.
            db = await waitForDb(6000);
        }
        if (!db) {
            if (gridEl) {
                gridEl.innerHTML = '<div class="col-12"><div class="form-msg bad">' +
                    esc(T('hotels.err.services', 'Our hotel catalogue is temporarily unavailable. Please refresh the page.')) +
                    '</div></div>';
            }
            return;
        }

        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        var rows = [];
        var denied = [];

        // 1. Inventory hotels
        try {
            var hotelSnap = await mod.getDocs(mod.collection(db, 'hotels'));
            hotelSnap.forEach(function (d) {
                var data = d.data() || {};
                if (data.active === false) return;
                rows.push(fromHotelDoc(d.id, data));
            });
        } catch (error) {
            console.warn('[Hotels] hotels read failed:', error && error.message);
            denied.push('hotels');
        }

        // 2. Hotel products (bookable through Moyasar)
        try {
            var prodQ = mod.query(mod.collection(db, 'products'), mod.where('status', '==', 'active'));
            var prodSnap = await mod.getDocs(prodQ);
            prodSnap.forEach(function (d) {
                var data = d.data() || {};
                if (!isHotelProduct(data)) return;
                var row = fromProductDoc(d.id, data);
                if (isNaN(row.price)) return; // not payable — skip rather than mislead
                rows.push(row);
            });
        } catch (error) {
            console.warn('[Hotels] products read failed:', error && error.message);
            denied.push('products');
        }

        if (!rows.length && denied.length) {
            showMsg(T('hotels.err.denied', 'We could not read the hotel catalogue. Please contact our office.'), 'bad');
        }

        state.rows = rows;
        buildCityOptions();
        render();
    }

    function waitForDb(timeoutMs) {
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

    function buildCityOptions() {
        var select = $('ht-city');
        if (!select) return;

        var cities = [];
        state.rows.forEach(function (row) {
            var city = String(row.city || '').trim();
            if (city && cities.indexOf(city) === -1) cities.push(city);
        });
        cities.sort(function (a, b) { return a.localeCompare(b); });

        select.innerHTML = '<option value="">' + esc(T('hotels.filter.allCities', 'All cities')) + '</option>' +
            cities.map(function (city) {
                return '<option value="' + esc(city) + '">' + esc(city) + '</option>';
            }).join('');
    }

    /* ---------- Render ---------- */
    function visibleRows() {
        return state.rows.filter(function (row) {
            if (state.city && String(row.city) !== state.city) return false;
            if (state.stars && row.stars < state.stars) return false;
            if (state.maxPrice && (isNaN(row.price) || row.price > state.maxPrice)) return false;
            return true;
        });
    }

    function starHtml(stars) {
        if (!stars) return '<span class="hotel-stars">' + esc(T('hotels.unrated', 'Unrated')) + '</span>';
        var out = '';
        for (var i = 0; i < stars; i++) out += '<i class="fas fa-star" aria-hidden="true"></i>';
        return '<span class="hotel-stars" aria-label="' + stars + '">' + out + '</span>';
    }

    function cardHtml(row) {
        var badge = row.bookable
            ? '<span class="hotel-pill instant"><i class="fas fa-bolt" aria-hidden="true"></i>' +
              esc(T('hotels.instant', 'Instant booking')) + '</span>'
            : '<span class="hotel-pill request"><i class="fas fa-headset" aria-hidden="true"></i>' +
              esc(T('hotels.request', 'On request')) + '</span>';

        var ctaLabel = row.bookable
            ? T('hotels.bookNow', 'Book now')
            : T('hotels.enquire', 'Request stay');

        var media = row.image
            ? '<img src="' + esc(row.image) + '" alt="' + esc(row.name) + '" loading="lazy" onerror="this.style.display=\'none\'">'
            : '<i class="fas fa-hotel" aria-hidden="true"></i>';

        return '' +
            '<div class="col-md-6 col-lg-4">' +
              '<article class="hotel-card">' +
                '<div class="hotel-media">' + media + '</div>' +
                '<div class="p-4 d-flex flex-column flex-grow-1">' +
                  '<div class="d-flex justify-content-between align-items-start gap-2 mb-1">' +
                    '<h3 class="h6 fw-bold mb-0" style="color:var(--text-h);font-family:var(--ff-head);">' + esc(row.name) + '</h3>' +
                    badge +
                  '</div>' +
                  '<div style="font-size:.82rem;color:var(--text-muted);margin-bottom:6px;">' +
                    '<i class="fas fa-location-dot me-1" aria-hidden="true"></i>' +
                    esc([row.city, row.district].filter(Boolean).join(' · ') || T('hotels.cityUnknown', 'Saudi Arabia')) +
                  '</div>' +
                  '<div class="mb-3">' + starHtml(row.stars) + '</div>' +
                  '<div class="mt-auto d-flex justify-content-between align-items-end gap-2 pt-3" style="border-top:1px solid var(--border);">' +
                    '<div>' +
                      '<div style="font-size:.66rem;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:var(--text-muted);">' +
                        esc(T('hotels.perNight', 'Per night')) + '</div>' +
                      '<div class="hotel-price">' +
                        (isNaN(row.price) ? '—' : esc(money(row.price, row.currency))) +
                      '</div>' +
                    '</div>' +
                    '<a href="' + esc(row.href) + '" class="btn-blue" style="padding:7px 16px;font-size:.78rem;">' +
                      esc(ctaLabel) +
                    '</a>' +
                  '</div>' +
                '</div>' +
              '</article>' +
            '</div>';
    }

    function render() {
        if (!gridEl) return;
        var rows = visibleRows();

        if (countEl) {
            countEl.textContent = rows.length + ' ' + T('hotels.found', 'stays found');
        }

        if (!rows.length) {
            gridEl.innerHTML = '';
            if (emptyEl) emptyEl.style.display = 'block';
            return;
        }
        if (emptyEl) emptyEl.style.display = 'none';
        gridEl.innerHTML = rows.map(cardHtml).join('');
    }

    /* ---------- Wiring ---------- */
    var citySel = $('ht-city');
    if (citySel) citySel.addEventListener('change', function () { state.city = citySel.value; render(); });

    var starSel = $('ht-stars');
    if (starSel) starSel.addEventListener('change', function () { state.stars = parseInt(starSel.value, 10) || 0; render(); });

    var priceSel = $('ht-price');
    if (priceSel) priceSel.addEventListener('change', function () { state.maxPrice = parseInt(priceSel.value, 10) || 0; render(); });

    var resetBtn = $('ht-reset');
    if (resetBtn) {
        resetBtn.addEventListener('click', function () {
            state.city = ''; state.stars = 0; state.maxPrice = 0;
            if (citySel) citySel.value = '';
            if (starSel) starSel.value = '0';
            if (priceSel) priceSel.value = '0';
            hideMsg();
            render();
        });
    }

    window.addEventListener('danah-lang-change', function () {
        buildCityOptions();
        if (citySel) citySel.value = state.city;
        render();
    });

    /* ---------- Boot ---------- */
    (async function boot() {
        try {
            await load();
        } catch (error) {
            console.error('[Hotels] load failed:', error);
            if (gridEl) {
                gridEl.innerHTML = '<div class="col-12"><div class="form-msg bad">' +
                    esc(T('hotels.err.load', 'We could not load the hotel catalogue. Please try again shortly.')) +
                    '</div></div>';
            }
        }
    })();
})();
