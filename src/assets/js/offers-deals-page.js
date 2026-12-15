/* ============================================================
   DANAH TRAVEL — OFFERS & DEALS
   Path: ./src/assets/js/offers-deals-page.js
   ------------------------------------------------------------------
   Reads:
     • `cms_content` — published entries with type: 'banner'
     • `products`    — active products with featured: true
   Both collections are public-read per firestore.rules.
   ============================================================ */
(function () {
    'use strict';

    /* ---------- i18n ---------- */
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

    /* ---------- Text helpers ---------- */
    function anyText(value) {
        if (value == null) return '';
        if (typeof value === 'object' && !Array.isArray(value)) {
            return String(activeLang() === 'ar'
                ? (value.ar || value.en || '')
                : (value.en || value.ar || ''));
        }
        return String(value).trim();
    }
    function localized(data, enKeys, arKeys) {
        var en = '';
        for (var i = 0; i < enKeys.length; i++) {
            en = anyText(data[enKeys[i]]);
            if (en) break;
        }
        var ar = '';
        for (var j = 0; j < arKeys.length; j++) {
            ar = anyText(data[arKeys[j]]);
            if (ar) break;
        }
        return activeLang() === 'ar' ? (ar || en) : (en || ar);
    }
    function safeLink(value, fallback) {
        var v = String(value || '').trim();
        if (!v) return fallback;
        if (v.charAt(0) === '/' && v.charAt(1) !== '/') return v;
        if (/^https?:\/\//i.test(v)) return v;
        return fallback;
    }
    function parseNum(value) {
        if (typeof value === 'number') return isFinite(value) ? value : NaN;
        if (value == null) return NaN;
        var n = parseFloat(String(value).replace(/[^\d.]/g, ''));
        return isNaN(n) ? NaN : n;
    }
    function money(amount, currency) {
        if (isNaN(amount)) return '—';
        return (currency || T('checkout.currency', 'SAR')) + ' ' +
            amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }
    function toTime(value) {
        if (!value) return 0;
        try {
            if (typeof value.toDate === 'function') return value.toDate().getTime();
            if (typeof value.seconds === 'number') return value.seconds * 1000;
            var d = new Date(value);
            return isNaN(d.getTime()) ? 0 : d.getTime();
        } catch (_) { return 0; }
    }

    /* ---------- DOM refs ---------- */
    var msgEl = $('offers-msg');
    var bannersGrid = $('offers-banners-grid');
    var bannersLoading = $('offers-banners-loading');
    var bannersEmpty = $('offers-banners-empty');
    var featuredGrid = $('offers-featured-grid');
    var featuredLoading = $('offers-featured-loading');
    var featuredEmpty = $('offers-featured-empty');

    var state = { banners: [], products: [] };

    function showMsg(text, kind) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = 'form-msg mb-4 ' + (kind === 'ok' ? 'ok' : 'bad');
        msgEl.style.display = 'block';
    }
    function hideMsg() { if (msgEl) msgEl.style.display = 'none'; }

    /* ---------- Banners ---------- */
    function bannerCard(item) {
        var data = item.data;
        var title = localized(data, ['titleEn', 'title_en', 'title'], ['titleAr', 'title_ar', 'title_ar']);
        var body = localized(data, ['bodyEn', 'body_en', 'body', 'description'], ['bodyAr', 'body_ar', 'description_ar']);
        var image = data.image || data.imageUrl || data.image_url || '';
        var link = safeLink(data.link || data.url || data.ctaUrl || data.ctaLink, '/packages_pricing/');

        return '' +
            '<div class="col-md-6">' +
              '<article class="offer-banner">' +
                '<div class="offer-banner-media">' +
                  (image
                    ? '<img src="' + esc(image) + '" alt="' + esc(title) + '" loading="lazy" onerror="this.style.display=\'none\'">'
                    : '<i class="fas fa-bullhorn" aria-hidden="true"></i>') +
                '</div>' +
                '<div class="p-4 d-flex flex-column flex-grow-1">' +
                  '<div class="mb-2"><span class="offer-badge"><i class="fas fa-tags" aria-hidden="true"></i> ' +
                    esc(T('offers.banners.badge', 'Promotion')) + '</span></div>' +
                  '<h3 class="h6 fw-bold mb-2" style="font-family:var(--ff-head);color:var(--text-h);">' + esc(title || '—') + '</h3>' +
                  (body ? '<p class="mb-3" style="font-size:.84rem;color:var(--text-muted);line-height:1.65;">' + esc(body) + '</p>' : '') +
                  '<div class="mt-auto pt-2">' +
                    '<a href="' + esc(link) + '" class="btn-blue" style="justify-content:center;padding:9px 16px;font-size:.82rem;">' +
                      '<i class="fas fa-arrow-' + (activeLang() === 'ar' ? 'left' : 'right') + ' ms-2" aria-hidden="true"></i>' +
                      esc(T('offers.banners.view', 'View offer')) +
                    '</a>' +
                  '</div>' +
                '</div>' +
              '</article>' +
            '</div>';
    }

    /* ---------- Product cards ---------- */
    function productTitle(data) {
        return localized(data, ['title', 'title_en', 'titleEn'], ['title_ar', 'titleAr']);
    }
    function productSummary(data) {
        return localized(
            data,
            ['summary', 'description', 'subtitle', 'shortDescription'],
            ['summary_ar', 'description_ar', 'subtitle_ar', 'summaryAr']
        );
    }
    function productImage(data) {
        return (data.media && (data.media.thumbnail || data.media.hero)) ||
            data.image_url || data.image || '';
    }
    function productPrice(data) {
        var raw = (data.pricing && data.pricing.total_SAR) || data.price_SAR ||
            (data.price && data.price.amount) || data.fromPrice && data.fromPrice.amount;
        return parseNum(raw);
    }
    function productLocation(data) {
        var loc = data.location || data.destination;
        if (!loc) return '';
        if (typeof loc === 'string') return loc;
        if (Array.isArray(loc.cities) && loc.cities.length) return anyText(loc.cities[0]);
        return anyText(loc.country || loc.city || loc.name || '');
    }
    function productCard(item) {
        var id = item.id;
        var data = item.data;
        var title = productTitle(data);
        var summary = productSummary(data);
        var image = productImage(data);
        var price = productPrice(data);
        var currency = (data.price && data.price.currency) || 'SAR';
        var location = productLocation(data);
        var discount = parseNum(data.discountPercent || data.discount);
        var badge = (!isNaN(discount) && discount > 0)
            ? (discount.toLocaleString('en-US', { maximumFractionDigits: 0 }) + '% ' + T('offers.featured.off', 'OFF'))
            : T('offers.featured.badge', 'Featured');
        var detailsHref = '/package_details/?id=' + encodeURIComponent(id);
        var bookHref = '/checkout/?cartId=' + encodeURIComponent(id) + '&collection=products';

        return '' +
            '<div class="col-md-6 col-lg-4">' +
              '<article class="offer-card">' +
                '<div class="offer-card-media">' +
                  (image
                    ? '<img src="' + esc(image) + '" alt="' + esc(title) + '" loading="lazy" onerror="this.style.display=\'none\'">'
                    : '<i class="fas fa-suitcase-rolling" aria-hidden="true"></i>') +
                '</div>' +
                '<div class="p-4 d-flex flex-column flex-grow-1">' +
                  '<div class="d-flex flex-wrap align-items-center gap-2 mb-2">' +
                    '<span class="offer-badge"><i class="fas fa-star" aria-hidden="true"></i> ' + esc(badge) + '</span>' +
                    (location ? '<span style="font-size:.74rem;color:var(--text-muted);"><i class="fas fa-location-dot me-1" aria-hidden="true"></i>' + esc(location) + '</span>' : '') +
                  '</div>' +
                  '<h3 class="h6 fw-bold mb-1" style="font-family:var(--ff-head);color:var(--text-h);">' + esc(title || T('checkout.itemFallback', 'Selected travel package')) + '</h3>' +
                  (summary ? '<p class="mb-3" style="font-size:.82rem;color:var(--text-muted);line-height:1.6;">' + esc(summary) + '</p>' : '') +
                  '<div class="mt-auto pt-3" style="border-top:1px solid var(--border);">' +
                    '<div class="mb-2">' +
                      '<div style="font-size:.64rem;font-weight:800;text-transform:uppercase;letter-spacing:.5px;color:var(--text-muted);">' +
                        esc(T('offers.featured.from', 'Starting from')) + '</div>' +
                      '<div class="offer-price">' + esc(money(price, currency)) + '</div>' +
                    '</div>' +
                    '<div class="d-flex flex-wrap gap-2">' +
                      '<a href="' + detailsHref + '" class="btn-outline" style="flex:1 1 auto;justify-content:center;padding:8px 12px;font-size:.78rem;">' +
                        esc(T('offers.featured.details', 'View details')) +
                      '</a>' +
                      '<a href="' + bookHref + '" class="btn-blue" style="flex:1 1 auto;justify-content:center;padding:8px 12px;font-size:.78rem;">' +
                        esc(T('offers.featured.book', 'Book now')) +
                      '</a>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
              '</article>' +
            '</div>';
    }

    /* ---------- Rendering ---------- */
    function renderBanners() {
        if (!bannersGrid) return;
        if (state.banners.length) {
            state.banners.sort(function (a, b) { return toTime(b.data.createdAt) - toTime(a.data.createdAt); });
            bannersGrid.innerHTML = state.banners.map(bannerCard).join('');
            bannersGrid.style.display = '';
            if (bannersEmpty) bannersEmpty.style.display = 'none';
        } else {
            bannersGrid.innerHTML = '';
            bannersGrid.style.display = 'none';
            if (bannersEmpty) bannersEmpty.style.display = '';
        }
        if (bannersLoading) bannersLoading.style.display = 'none';
    }

    function renderProducts() {
        if (!featuredGrid) return;
        if (state.products.length) {
            featuredGrid.innerHTML = state.products.map(productCard).join('');
            featuredGrid.style.display = '';
            if (featuredEmpty) featuredEmpty.style.display = 'none';
        } else {
            featuredGrid.innerHTML = '';
            featuredGrid.style.display = 'none';
            if (featuredEmpty) featuredEmpty.style.display = '';
        }
        if (featuredLoading) featuredLoading.style.display = 'none';
    }

    /* ---------- Firestore ---------- */
    function waitForBridge(timeoutMs) {
        return new Promise(function (resolve) {
            var startedAt = Date.now();
            (function poll() {
                if (window.DanahFirebase && window.DanahFirebase.db) return resolve(window.DanahFirebase);
                if (Date.now() - startedAt > timeoutMs) return resolve(null);
                setTimeout(poll, 80);
            })();
        });
    }

    function isFeatured(data) {
        var f = data.featured;
        if (f === true || f === 1 || f === 'true' || f === 'yes' || f === 'featured') return true;
        if (data.isFeatured === true || data.feature === true) return true;
        var tags = data.tags;
        if (Array.isArray(tags) && tags.some(function (t) { return /featured/i.test(String(t)); })) return true;
        if (typeof tags === 'string' && /featured/i.test(tags)) return true;
        return false;
    }

    async function load() {
        hideMsg();
        var bridge = await waitForBridge(8000);
        if (!bridge || !bridge.db) {
            if (bannersLoading) bannersLoading.style.display = 'none';
            if (featuredLoading) featuredLoading.style.display = 'none';
            renderBanners();
            renderProducts();
            showMsg(T('offers.err.load', 'We could not load the offers right now. Please try again shortly.'), 'bad');
            return;
        }

        var db = bridge.db;
        var mod;
        try {
            mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        } catch (err) {
            console.error('[Offers] Firebase module failed:', err);
            if (bannersLoading) bannersLoading.style.display = 'none';
            if (featuredLoading) featuredLoading.style.display = 'none';
            showMsg(T('offers.err.load', 'We could not load the offers right now. Please try again shortly.'), 'bad');
            return;
        }

        var hadError = false;

        // 1. Published CMS banners
        try {
            var cmsSnap = await mod.getDocs(mod.collection(db, 'cms_content'));
            cmsSnap.forEach(function (docSnap) {
                var data = docSnap.data() || {};
                if (String(data.type || '').toLowerCase() !== 'banner') return;
                if (String(data.status || '').toLowerCase() !== 'published') return;
                state.banners.push({ id: docSnap.id, data: data });
            });
        } catch (err) {
            console.warn('[Offers] cms_content read failed:', err && err.message);
            hadError = true;
        }

        // 2. Featured active products (client-side filter avoids a composite index)
        try {
            var pQuery = mod.query(mod.collection(db, 'products'), mod.where('status', '==', 'active'));
            var pSnap = await mod.getDocs(pQuery);
            pSnap.forEach(function (docSnap) {
                var data = docSnap.data() || {};
                if (!isFeatured(data)) return;
                state.products.push({ id: docSnap.id, data: data });
            });
        } catch (err) {
            console.warn('[Offers] products read failed:', err && err.message);
            hadError = true;
        }

        renderBanners();
        renderProducts();

        if (hadError && !state.banners.length && !state.products.length) {
            showMsg(T('offers.err.load', 'We could not load the offers right now. Please try again shortly.'), 'bad');
        }
    }

    load().catch(function (err) {
        console.error('[Offers] load failed:', err);
        if (bannersLoading) bannersLoading.style.display = 'none';
        if (featuredLoading) featuredLoading.style.display = 'none';
        renderBanners();
        renderProducts();
        showMsg(T('offers.err.load', 'We could not load the offers right now. Please try again shortly.'), 'bad');
    });

    window.addEventListener('danah-lang-change', function () {
        if (!state.loaded) return;
        renderBanners();
        renderProducts();
    });
})();
