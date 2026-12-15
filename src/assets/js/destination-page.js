/* ============================================================
   DANAH TRAVEL — DESTINATIONS
   Path: ./src/assets/js/destination-page.js
   ------------------------------------------------------------------
   Reads published `cms_content` entries (type: destination) and
   renders destination cards. When no CMS entries exist (or the read
   fails) the static fallback cards in the page stay visible.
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
    function anyText(value) {
        if (value == null) return '';
        if (typeof value === 'object' && !Array.isArray(value)) {
            return String(activeLang() === 'ar' ? (value.ar || value.en || '') : (value.en || value.ar || ''));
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
    function toTime(value) {
        if (!value) return 0;
        try {
            if (typeof value.toDate === 'function') return value.toDate().getTime();
            if (typeof value.seconds === 'number') return value.seconds * 1000;
            var d = new Date(value);
            return isNaN(d.getTime()) ? 0 : d.getTime();
        } catch (_) { return 0; }
    }

    var gridEl = $('dest-grid');
    var fallbackEl = $('dest-fallback');
    var loadingEl = $('dest-loading');
    var emptyFilterEl = $('dest-empty-filter');
    var msgEl = $('dest-msg');

    var state = { filter: 'all', items: [], loaded: false };

    /* ---------- Region detection ---------- */
    function detectRegion(data) {
        var chunks = [
            data.region, data.area, data.country, data.city, data.slug,
            data.titleEn, data.titleAr, data.bodyEn, data.bodyAr,
            data.title, data.destination
        ].map(function (v) { return typeof v === 'string' ? v : (v && (v.en || v.ar) || ''); }).join(' ').toLowerCase();

        if (/ksa|saudi|riyadh|al[- ]?ula|jeddah|makkah|madinah|medina|abha|taif|red sea/.test(chunks)) return 'ksa';
        if (/gulf|gcc|uae|emirates|dubai|abu dhabi|qatar|doha|kuwait|bahrain|manama|oman|muscat/.test(chunks)) return 'gulf';
        if (/europe|uk|britain|london|paris|france|schengen|italy|spain|germany|turkey|türkiye|istanbul/.test(chunks)) return 'europe';
        if (/asia|maldives|bali|thailand|bangkok|japan|tokyo|kuala|singapore|malaysia|indonesia/.test(chunks)) return 'asia';
        return 'other';
    }

    /* ---------- Cards ---------- */
    function cardMarkup(item) {
        var data = item.data || {};
        var title = localized(data, ['titleEn', 'title_en', 'title'], ['titleAr', 'title_ar']) || T('destpage.card.fallbackTitle', 'Destination');
        var body = localized(data, ['bodyEn', 'body_en', 'body', 'description'], ['bodyAr', 'body_ar', 'description_ar']);
        var image = data.image || data.imageUrl || data.image_url || '';
        var region = detectRegion(data);
        var regionKey = ['ksa', 'gulf', 'europe', 'asia'].indexOf(region) !== -1 ? region : 'other';

        return '' +
            '<div class="col-md-6 col-lg-3 dest-col" data-region="' + region + '">' +
              '<article class="glass-card dest-card h-100">' +
                '<div class="dest-media">' +
                  (image
                    ? '<img src="' + esc(image) + '" alt="' + esc(title) + '" loading="lazy" onerror="this.style.display=\'none\'">'
                    : '<i class="fas fa-map-pin" aria-hidden="true"></i>') +
                '</div>' +
                '<div class="p-4 d-flex flex-column flex-grow-1 text-start">' +
                  '<span class="dest-region">' + esc(T('destpage.region.' + regionKey, 'Destination')) + '</span>' +
                  '<h3 class="h6 fw-bold mt-2 mb-1" style="color: var(--text-h);">' + esc(title) + '</h3>' +
                  '<p class="mb-3" style="font-size: .83rem; color: var(--text-muted);">' + esc(body) + '</p>' +
                  '<div class="mt-auto d-flex flex-wrap gap-2">' +
                    '<a href="/packages_pricing/" class="btn-blue" style="padding: 7px 12px; font-size: .78rem;">' +
                      esc(T('destpage.card.packages', 'View packages')) + '</a>' +
                    '<a href="/hotels/" class="btn-outline" style="padding: 7px 12px; font-size: .78rem;">' +
                      esc(T('destpage.card.hotels', 'Find hotels')) + '</a>' +
                  '</div>' +
                '</div>' +
              '</article>' +
            '</div>';
    }

    /* ---------- Filtering ---------- */
    function applyFilter() {
        var shown = 0;
        var cols = document.querySelectorAll('.dest-col[data-region]');
        Array.prototype.forEach.call(cols, function (col) {
            var container = col.closest ? col.closest('.row') : null;
            var containerVisible = !container || container.style.display !== 'none';
            var match = state.filter === 'all' || col.getAttribute('data-region') === state.filter;
            var show = containerVisible && match;
            col.style.display = show ? '' : 'none';
            if (show) shown += 1;
        });
        if (emptyFilterEl) emptyFilterEl.style.display = (state.loaded && shown === 0) ? '' : 'none';
    }

    var filterBtns = Array.prototype.slice.call(document.querySelectorAll('.dest-filter'));
    filterBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
            state.filter = btn.getAttribute('data-filter') || 'all';
            filterBtns.forEach(function (b) {
                b.classList.remove('active', 'btn-blue');
                b.classList.add('btn-outline-secondary');
            });
            btn.classList.add('active', 'btn-blue');
            btn.classList.remove('btn-outline-secondary');
            applyFilter();
        });
    });

    /* ---------- Rendering ---------- */
    function render() {
        if (!gridEl) return;
        if (state.items.length) {
            state.items.sort(function (a, b) { return toTime(b.data.createdAt) - toTime(a.data.createdAt); });
            gridEl.innerHTML = state.items.map(cardMarkup).join('');
            gridEl.style.display = '';
            if (fallbackEl) fallbackEl.style.display = 'none';
        } else {
            gridEl.innerHTML = '';
            gridEl.style.display = 'none';
            if (fallbackEl) fallbackEl.style.display = '';
        }
        if (loadingEl) loadingEl.style.display = 'none';
        applyFilter();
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

    async function load() {
        var bridge = await waitForBridge(8000);
        if (!bridge || !bridge.db) {
            state.loaded = true;
            render();
            return;
        }
        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var snap = await mod.getDocs(mod.collection(bridge.db, 'cms_content'));
            snap.forEach(function (docSnap) {
                var data = docSnap.data() || {};
                if (String(data.type || '').toLowerCase() !== 'destination') return;
                if (String(data.status || '').toLowerCase() !== 'published') return;
                state.items.push({ id: docSnap.id, data: data });
            });
        } catch (err) {
            console.warn('[Destinations] cms_content read failed:', err && err.message);
            if (msgEl) {
                msgEl.className = 'form-msg mb-4';
                msgEl.textContent = T('destpage.err.load', 'Live destination updates are unavailable right now — showing our curated picks.');
                msgEl.style.display = 'block';
            }
        }
        state.loaded = true;
        render();
    }

    load().catch(function (err) {
        console.error('[Destinations] load failed:', err);
        state.loaded = true;
        render();
    });

    window.addEventListener('danah-lang-change', function () {
        if (!state.loaded) return;
        if (state.items.length) render();
        else applyFilter();
    });
})();
