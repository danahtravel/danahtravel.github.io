/* ============================================================
   DANAH TRAVEL — BLOG / TRAVEL GUIDES
   Path: ./src/assets/js/blog-page.js
   ------------------------------------------------------------------
   Reads published `cms_content` entries with type: 'guide' and
   renders a card grid linking to /post_1/. Static fallback cards
   stay visible when no CMS guides are available.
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

    var gridEl = $('blog-grid');
    var fallbackEl = $('blog-fallback');
    var loadingEl = $('blog-loading');
    var emptyEl = $('blog-empty');
    var countEl = $('blog-count');
    var searchEl = $('blog-search');

    var state = { items: [], query: '', loaded: false };

    /* ---------- Cards ---------- */
    function cardMarkup(item) {
        var data = item.data || {};
        var title = localized(data, ['titleEn', 'title_en', 'title'], ['titleAr', 'title_ar']) || T('blog.guide', 'Travel guide');
        var body = localized(data, ['bodyEn', 'body_en', 'body', 'description'], ['bodyAr', 'body_ar', 'description_ar']);
        var image = data.image || data.imageUrl || data.image_url || '';
        var tag = data.category || data.tag ||
            localized(data, ['categoryEn', 'tagEn'], ['categoryAr', 'tagAr']) ||
            T('blog.guide', 'Travel guide');

        return '' +
            '<div class="col-md-6 col-lg-3 blog-col">' +
              '<article class="glass-card blog-card h-100">' +
                '<div class="blog-media">' +
                  (image
                    ? '<img src="' + esc(image) + '" alt="' + esc(title) + '" loading="lazy" onerror="this.style.display=\'none\'">'
                    : '<i class="fas fa-book-open" aria-hidden="true"></i>') +
                '</div>' +
                '<div class="p-4 d-flex flex-column flex-grow-1 text-start">' +
                  '<span class="blog-tag">' + esc(tag) + '</span>' +
                  '<h3 class="h6 fw-bold mt-2 mb-1" style="color: var(--text-h);">' + esc(title) + '</h3>' +
                  (body ? '<p class="mb-3 blog-excerpt">' + esc(body) + '</p>' : '') +
                  '<a href="/post_1/" class="btn-outline mt-auto" style="justify-content: center; padding: 8px 12px; font-size: .8rem;">' +
                    esc(T('blog.read', 'Read the guide')) +
                  '</a>' +
                '</div>' +
              '</article>' +
            '</div>';
    }

    /* ---------- Search & count ---------- */
    function applySearch() {
        var q = state.query;
        var shown = 0;
        var cols = document.querySelectorAll('.blog-col');
        Array.prototype.forEach.call(cols, function (col) {
            var container = col.closest ? col.closest('.row') : null;
            var containerVisible = !container || container.style.display !== 'none';
            var text = (col.textContent || '').toLowerCase();
            var match = !q || text.indexOf(q) !== -1;
            var show = containerVisible && match;
            col.style.display = show ? '' : 'none';
            if (show) shown += 1;
        });
        if (countEl) {
            countEl.textContent = state.loaded
                ? (shown + ' ' + T('blog.found', 'guides found'))
                : '';
        }
        if (emptyEl) emptyEl.style.display = (state.loaded && shown === 0) ? '' : 'none';
    }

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
        applySearch();
    }

    if (searchEl) {
        searchEl.addEventListener('input', function () {
            state.query = searchEl.value.trim().toLowerCase();
            applySearch();
        });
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
                if (String(data.type || '').toLowerCase() !== 'guide') return;
                if (String(data.status || '').toLowerCase() !== 'published') return;
                state.items.push({ id: docSnap.id, data: data });
            });
        } catch (err) {
            console.warn('[Blog] cms_content read failed:', err && err.message);
        }
        state.loaded = true;
        render();
    }

    load().catch(function (err) {
        console.error('[Blog] load failed:', err);
        state.loaded = true;
        render();
    });

    window.addEventListener('danah-lang-change', function () {
        if (!state.loaded) return;
        render();
    });
})();
