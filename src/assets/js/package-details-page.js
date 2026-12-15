/* ============================================================
   DANAH TRAVEL — PACKAGE DETAILS
   Path: ./src/assets/js/package-details-page.js
   ------------------------------------------------------------------
   Reads `products/{id}` (public read per firestore.rules) and renders
   the itinerary, inclusions/exclusions and a passenger calculator.

   The calculator is an ESTIMATE only. Checkout re-prices the order
   server-side from `pricing.total_SAR` before Moyasar creates an
   invoice — the client never sends an amount.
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

    var state = { id: '', collection: 'products', product: null, unit: NaN, currency: 'SAR', pax: 1 };

    /* ---------- Helpers ---------- */
    function parseNum(value) {
        if (typeof value === 'number') return isFinite(value) ? value : NaN;
        if (value == null) return NaN;
        var num = parseFloat(String(value).replace(/[^\d.]/g, ''));
        return isNaN(num) ? NaN : num;
    }

    // Handles both {en, ar} objects and plain strings.
    function text(value, fallback) {
        if (value == null) return fallback || '';
        if (typeof value === 'string') return value;
        if (typeof value === 'number') return String(value);
        if (typeof value === 'object') {
            return activeLang() === 'ar'
                ? (value.ar || value.en || fallback || '')
                : (value.en || value.ar || fallback || '');
        }
        return fallback || '';
    }

    function money(amount, currency) {
        var code = currency || T('checkout.currency', 'SAR');
        if (isNaN(amount)) return '—';
        return code + ' ' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function unitPriceOf(data) {
        return parseNum(
            (data.pricing && data.pricing.total_SAR)
            || data.price_SAR
            || (data.price && data.price.amount)
            || (data.fromPrice && data.fromPrice.amount)
        );
    }

    function currencyOf(data) {
        return (data.price && data.price.currency)
            || (data.fromPrice && data.fromPrice.currency)
            || (data.pricing && data.pricing.currency)
            || 'SAR';
    }

    /* ---------- Render ---------- */
    function renderChips(data) {
        var chips = [];
        var days = data.durationDays || parseNum(data.duration);
        if (days) {
            chips.push('<span class="pkg-chip"><i class="fas fa-clock" aria-hidden="true"></i>' +
                (isNaN(days) ? esc(String(data.duration)) : esc(days + ' ' + T('pkgd.days', 'days'))) + '</span>');
        }

        var dest = data.destination || data.location;
        var destLabel = '';
        if (typeof dest === 'string') destLabel = dest;
        else if (dest) destLabel = [text(dest.city, ''), text(dest.country, '')].filter(Boolean).join(', ');
        if (destLabel) {
            chips.push('<span class="pkg-chip"><i class="fas fa-location-dot" aria-hidden="true"></i>' + esc(destLabel) + '</span>');
        }

        if (data.rating && (data.rating.score || data.rating.count)) {
            var score = data.rating.score;
            chips.push('<span class="pkg-chip"><i class="fas fa-star" style="color:var(--amber);" aria-hidden="true"></i>' +
                esc(score ? String(score) : T('pkgd.rated', 'Rated')) + '</span>');
        }

        if (data.type || data.category) {
            chips.push('<span class="pkg-chip"><i class="fas fa-tag" aria-hidden="true"></i>' + esc(String(data.category || data.type)) + '</span>');
        }

        var el = $('pkg-chips');
        if (el) el.innerHTML = chips.join('');
    }

    function renderItinerary(data) {
        var el = $('pkg-itinerary');
        if (!el) return;

        var items = Array.isArray(data.itinerary) ? data.itinerary : [];
        if (!items.length) {
            el.innerHTML = '<p class="mb-0" style="font-size:.86rem;color:var(--text-muted);">' +
                esc(T('pkgd.noItinerary', 'A detailed day-by-day plan is available from our concierge on request.')) +
                '</p>';
            return;
        }

        el.innerHTML = items.map(function (item, index) {
            var dayNum = item.day || (index + 1);
            var title = text(item.title || item.name, '');
            var detail = text(item.detail || item.description, '');
            return '' +
                '<div class="itin-item">' +
                  '<div class="itin-day"><small>' + esc(T('pkgd.day', 'DAY')) + '</small>' + esc(String(dayNum)) + '</div>' +
                  '<div>' +
                    (title ? '<div class="itin-title">' + esc(title) + '</div>' : '') +
                    (detail ? '<div class="itin-detail">' + esc(detail) + '</div>' : '') +
                  '</div>' +
                '</div>';
        }).join('');
    }

    function renderList(elId, items, emptyKey, emptyFallback) {
        var el = $(elId);
        if (!el) return;

        var list = Array.isArray(items) ? items : [];
        if (!list.length) {
            el.innerHTML = '<li style="color:var(--text-muted);font-size:.84rem;border:none;">' +
                esc(T(emptyKey, emptyFallback)) + '</li>';
            return;
        }

        el.innerHTML = list.map(function (item) {
            var label = text(item, '');
            if (!label) return '';
            return '<li><i class="fas fa-check" style="color:#059669;" aria-hidden="true"></i><span>' + esc(label) + '</span></li>';
        }).join('');
    }

    function renderCalculator() {
        var unit = state.unit;
        if ($('pkg-unit')) $('pkg-unit').textContent = money(unit, state.currency);

        var total = isNaN(unit) ? NaN : unit * state.pax;
        if ($('pkg-subtotal')) $('pkg-subtotal').textContent = money(total, state.currency);
        if ($('pkg-total')) $('pkg-total').textContent = money(total, state.currency);

        var btn = $('pkg-checkout');
        if (btn) btn.disabled = isNaN(unit) || unit <= 0;
    }

    function renderAll() {
        var data = state.product;
        if (!data) return;

        if ($('pkg-title')) {
            var titleValue = activeLang() === 'ar'
                ? (data.titleAr || data.title_ar || data.title)
                : (data.title || data.titleAr || data.title_ar);
            $('pkg-title').textContent = text(titleValue, T('checkout.itemFallback', 'Travel package'));
        }
        if ($('pkg-summary')) {
            var summaryValue = activeLang() === 'ar'
                ? (data.descriptionAr || data.summaryAr || data.summary || data.tagline || data.description)
                : (data.summary || data.tagline || data.description || data.descriptionAr);
            $('pkg-summary').textContent = text(summaryValue, T('pkgd.noSummary', 'A Danah curated travel package.'));
        }

        var hero = (data.media && (data.media.hero || data.media.thumbnail)) || data.image || data.image_url;
        var heroEl = $('pkg-hero');
        if (hero && heroEl) {
            heroEl.innerHTML = '<img src="' + esc(hero) + '" alt="' + esc(text(data.title, '')) +
                '" style="width:100%;height:100%;object-fit:cover;" onerror="this.style.display=\'none\'">';
        }

        renderChips(data);
        renderItinerary(data);
        renderList('pkg-inclusions', data.inclusions, 'pkgd.noInclusions', 'Inclusions are confirmed by our concierge.');
        renderList('pkg-exclusions', data.exclusions, 'pkgd.noExclusions', 'Anything not listed under inclusions.');
        renderCalculator();

        if ($('pkg-loading')) $('pkg-loading').style.display = 'none';
        if ($('pkg-content')) $('pkg-content').style.display = 'block';
        if (typeof window.applyTranslations === 'function') window.applyTranslations(activeLang());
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
        var params = new URLSearchParams(window.location.search);
        /* Prefer the plain ?id= contract; fall back to the legacy ?packageId=. */
        var rawId = (params.get('id') || params.get('packageId') || '').trim();
        state.id = /^[A-Za-z0-9_.\-]{1,128}$/.test(rawId) ? rawId : '';
        var rawCollection = (params.get('collection') || 'products').trim();
        state.collection = /^[A-Za-z0-9_]{1,60}$/.test(rawCollection) ? rawCollection : 'products';

        if (!state.id) {
            if ($('pkg-loading')) $('pkg-loading').style.display = 'none';
            if ($('pkg-missing')) $('pkg-missing').style.display = 'block';
            return;
        }

        var db = await waitForDb(8000);
        if (!db) {
            if ($('pkg-loading')) $('pkg-loading').style.display = 'none';
            if ($('pkg-missing')) $('pkg-missing').style.display = 'block';
            return;
        }

        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var snap = await mod.getDoc(mod.doc(db, state.collection, state.id));

            if (!snap.exists()) {
                if ($('pkg-loading')) $('pkg-loading').style.display = 'none';
                if ($('pkg-missing')) $('pkg-missing').style.display = 'block';
                return;
            }

            var data = snap.data() || {};
            state.product = data;
            state.unit = unitPriceOf(data);
            state.currency = currencyOf(data);
            renderAll();
        } catch (error) {
            console.error('[PackageDetails] load failed:', error);
            if ($('pkg-loading')) $('pkg-loading').style.display = 'none';
            if ($('pkg-missing')) {
                var title = $('pkg-missing').querySelector('h1');
                var desc = $('pkg-missing').querySelector('p');
                if (title) title.textContent = T('pkgd.error.title', 'We could not load this package');
                if (desc) desc.textContent = T('pkgd.error.desc', 'Please refresh the page or contact our office.');
                $('pkg-missing').style.display = 'block';
            }
        }
    }

    /* ---------- Wiring ---------- */
    var paxSel = $('pkg-pax');
    if (paxSel) {
        paxSel.addEventListener('change', function () {
            var next = parseInt(paxSel.value, 10);
            state.pax = (isNaN(next) || next < 1) ? 1 : Math.min(next, 10);
            paxSel.value = String(state.pax);
            renderCalculator();
        });
    }

    var checkoutBtn = $('pkg-checkout');
    if (checkoutBtn) {
        checkoutBtn.addEventListener('click', function () {
            if (!state.id) return;
            window.location.href = '/checkout/?cartId=' + encodeURIComponent(state.id)
                + '&collection=' + encodeURIComponent(state.collection) + '&qty=' + state.pax;
        });
    }

    window.addEventListener('danah-lang-change', function () {
        if (state.product) renderAll();
    });

    load();
})();
