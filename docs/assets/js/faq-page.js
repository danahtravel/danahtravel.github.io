/* ============================================================
   DANAH TRAVEL — FAQ HUB
   Path: ./src/assets/js/faq-page.js
   ------------------------------------------------------------------
   • Reads published `cms_content` entries with type: 'faq'
   • Always includes bilingual static fallback items covering
     flights, hotels, Umrah/Nusuk permits, Moyasar & N-Genius
     payments, and refunds.
   • Interactive Bootstrap accordion with category chips + search.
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

    /* ---------- Fallback FAQ items ---------- */
    var FALLBACK_DEFS = [
        {
            cat: 'flights',
            qKey: 'faqpg.fb.flights1.q', aKey: 'faqpg.fb.flights1.a',
            qEn: 'How quickly will I receive my flight e-ticket?',
            aEn: 'For most standard international and domestic routes, your e-ticket is issued instantly once payment is confirmed. Group bookings and charter flights may take up to 2 hours. We send the ticket by email and WhatsApp as soon as it is issued.'
        },
        {
            cat: 'flights',
            qKey: 'faqpg.fb.flights2.q', aKey: 'faqpg.fb.flights2.a',
            qEn: 'Can I change or cancel my flight after booking?',
            aEn: "Yes — changes and cancellations follow the airline's fare rules. Contact our team as early as possible and we will explain the available options, penalties and any fare difference before you decide."
        },
        {
            cat: 'hotels',
            qKey: 'faqpg.fb.hotels1.q', aKey: 'faqpg.fb.hotels1.a',
            qEn: 'How do I know my hotel booking is confirmed?',
            aEn: 'You receive a booking confirmation with the hotel name, room type, check-in and check-out dates, and a payment receipt. Your confirmed stays also appear under My Bookings in your Danah account.'
        },
        {
            cat: 'umrah',
            qKey: 'faqpg.fb.umrah1.q', aKey: 'faqpg.fb.umrah1.a',
            qEn: 'Do I need a Nusuk permit for Umrah?',
            aEn: 'Yes. Every pilgrim needs a valid Nusuk permit before entering the Mataf. Danah submits permit applications for every seat in the group and shares the approved permit with you before departure.'
        },
        {
            cat: 'umrah',
            qKey: 'faqpg.fb.umrah2.q', aKey: 'faqpg.fb.umrah2.a',
            qEn: 'Are Nusuk permits refundable if I cancel?',
            aEn: 'No. Issued Nusuk permits, visa fees and government charges already paid are non-refundable in all cases. Umrah packages also follow a stricter cancellation schedule of 25% / 50% / 75% / 100% depending on how many days remain before departure.'
        },
        {
            cat: 'payments',
            qKey: 'faqpg.fb.pay1.q', aKey: 'faqpg.fb.pay1.a',
            qEn: 'Which payment methods and gateways do you support?',
            aEn: "We accept mada, Visa and Mastercard through our single active gateway: SNB ePay (Saudi National Bank) Hosted Checkout, or Moyasar as the SNB-approved PSP. Payments are completed on the gateway's secure hosted page — Danah never sees or stores your full card details."
        },
        {
            cat: 'payments',
            qKey: 'faqpg.fb.pay2.q', aKey: 'faqpg.fb.pay2.a',
            qEn: 'Is online payment secure, and will I receive a VAT invoice?',
            aEn: 'Yes. Payments use PCI-DSS SAQ-A compliant hosted checkout with 3-D Secure 2 (3DS2) verification, and all amounts are validated server-side against our Firestore catalogue in SAR. After payment you receive a ZATCA-compliant electronic invoice with a QR code showing the 15% VAT.'
        },
        {
            cat: 'refunds',
            qKey: 'faqpg.fb.refund1.q', aKey: 'faqpg.fb.refund1.a',
            qEn: 'What is the cancellation and refund schedule?',
            aEn: 'For flights, hotels and packages: 30+ days before departure 10% penalty, 14–29 days 25%, 7–13 days 50%, and under 7 days 100%. Umrah packages follow 25% / 50% / 75% / 100% and Nusuk permits are non-refundable. VAT at 15% is charged on the penalty, not on the refund.'
        },
        {
            cat: 'refunds',
            qKey: 'faqpg.fb.refund2.q', aKey: 'faqpg.fb.refund2.a',
            qEn: 'How long do refunds take to reach my account?',
            aEn: 'Approved refunds are processed exclusively through the payment gateway back to the original payment card (SNB ePay or Moyasar as the SNB-approved PSP) and usually appear within 7–14 business days depending on your bank. Where eligible, you can instead request a Danah credit note valid for 12 months.'
        }
    ];

    function fallbackItems() {
        return FALLBACK_DEFS.map(function (def) {
            return {
                cat: def.cat,
                titleEn: def.qEn,
                title: T(def.qKey, def.qEn),
                body: T(def.aKey, def.aEn),
                source: 'fallback'
            };
        });
    }

    /* ---------- CMS text helpers ---------- */
    function enField(data, keys) {
        for (var i = 0; i < keys.length; i++) {
            var v = data[keys[i]];
            if (v == null) continue;
            if (typeof v === 'object' && !Array.isArray(v)) {
                if (v.en) return String(v.en);
            } else if (String(v).trim()) {
                return String(v).trim();
            }
        }
        return '';
    }
    function arField(data, keys) {
        for (var i = 0; i < keys.length; i++) {
            var v = data[keys[i]];
            if (v == null) continue;
            if (typeof v === 'object' && !Array.isArray(v)) {
                if (v.ar) return String(v.ar);
            } else if (String(v).trim()) {
                return String(v).trim();
            }
        }
        return '';
    }

    function inferCategory(text) {
        var s = String(text || '').toLowerCase();
        if (/umrah|nusuk|makkah|madinah|عمرة|نسك|مكة|المدينة/.test(s)) return 'umrah';
        if (/refund|cancel|استرداد|إلغاء/.test(s)) return 'refunds';
        if (/moyasar|ngenius|payment|invoice|pay|ميسر|نيجينيوس|دفع|فاتورة/.test(s)) return 'payments';
        if (/hotel|stay|room|فندق|غرفة|إقامة/.test(s)) return 'hotels';
        if (/flight|ticket|airline|pnr|رحلة|تذكرة|طيران/.test(s)) return 'flights';
        return 'general';
    }
    function normalizeCategory(raw, text) {
        var c = String(raw || '').trim().toLowerCase();
        if (['flights', 'hotels', 'umrah', 'payments', 'refunds'].indexOf(c) !== -1) return c;
        if (c === 'flight') return 'flights';
        if (c === 'hotel') return 'hotels';
        if (c === 'payment') return 'payments';
        if (c === 'refund' || c === 'cancellation') return 'refunds';
        if (c === 'nusuk') return 'umrah';
        return inferCategory(text);
    }

    /* ---------- DOM ---------- */
    var accordionEl = $('faq-accordion');
    var loadingEl = $('faq-loading');
    var emptyEl = $('faq-empty');
    var searchEl = $('faq-search');
    var catBtns = Array.prototype.slice.call(document.querySelectorAll('.faq-cat'));

    var state = { raw: [], cat: 'all', query: '', loaded: false };

    function cmsItems() {
        return state.raw.map(function (entry) {
            return {
                cat: entry.cat,
                titleEn: entry.titleEn,
                title: activeLang() === 'ar' ? (entry.titleAr || entry.titleEn) : (entry.titleEn || entry.titleAr),
                body: activeLang() === 'ar' ? (entry.bodyAr || entry.bodyEn) : (entry.bodyEn || entry.bodyAr),
                source: 'cms'
            };
        });
    }

    function combinedItems() {
        var cms = cmsItems();
        var known = {};
        cms.forEach(function (item) {
            var key = String(item.titleEn || '').trim().toLowerCase();
            if (key) known[key] = true;
        });
        var fallback = fallbackItems().filter(function (item) {
            return !known[String(item.titleEn || '').trim().toLowerCase()];
        });
        return cms.concat(fallback);
    }

    function applyFilters() {
        if (!accordionEl) return;
        var shown = 0;
        var items = accordionEl.querySelectorAll('.accordion-item');
        Array.prototype.forEach.call(items, function (el) {
            var cat = el.getAttribute('data-cat') || 'general';
            var catOk = state.cat === 'all' || cat === state.cat;
            var text = (el.textContent || '').toLowerCase();
            var qOk = !state.query || text.indexOf(state.query) !== -1;
            var show = catOk && qOk;
            el.style.display = show ? '' : 'none';
            if (show) shown += 1;
        });
        if (emptyEl) emptyEl.style.display = (state.loaded && shown === 0) ? 'block' : 'none';
    }

    function render() {
        if (!accordionEl) return;
        var items = combinedItems();
        accordionEl.innerHTML = items.map(function (item, index) {
            var expanded = index === 0;
            var headId = 'faqHead' + index;
            var itemId = 'faqItem' + index;
            return '' +
                '<div class="accordion-item" data-cat="' + esc(item.cat) + '">' +
                  '<h2 class="accordion-header" id="' + headId + '">' +
                    '<button class="accordion-button' + (expanded ? '' : ' collapsed') + '" type="button" ' +
                            'data-bs-toggle="collapse" data-bs-target="#' + itemId + '" ' +
                            'aria-expanded="' + (expanded ? 'true' : 'false') + '" aria-controls="' + itemId + '">' +
                      esc(item.title) +
                    '</button>' +
                  '</h2>' +
                  '<div id="' + itemId + '" class="accordion-collapse collapse' + (expanded ? ' show' : '') + '" ' +
                       'aria-labelledby="' + headId + '" data-bs-parent="#faq-accordion">' +
                    '<div class="accordion-body">' + esc(item.body) + '</div>' +
                  '</div>' +
                '</div>';
        }).join('');
        if (loadingEl) loadingEl.style.display = 'none';
        applyFilters();
    }

    /* ---------- Filters ---------- */
    catBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
            state.cat = btn.getAttribute('data-cat') || 'all';
            catBtns.forEach(function (b) {
                b.classList.remove('active', 'btn-blue');
                b.classList.add('btn-outline-secondary');
            });
            btn.classList.add('active', 'btn-blue');
            btn.classList.remove('btn-outline-secondary');
            applyFilters();
        });
    });

    if (searchEl) {
        searchEl.addEventListener('input', function () {
            state.query = searchEl.value.trim().toLowerCase();
            applyFilters();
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
                if (String(data.type || '').toLowerCase() !== 'faq') return;
                if (String(data.status || '').toLowerCase() !== 'published') return;

                var titleEn = enField(data, ['titleEn', 'title_en', 'title', 'questionEn', 'question']) ||
                    enField(data, ['titleAr', 'title_ar', 'questionAr']);
                var titleAr = arField(data, ['titleAr', 'title_ar', 'questionAr']) ||
                    arField(data, ['titleEn', 'title_en', 'title', 'questionEn', 'question']) || titleEn;
                var bodyEn = enField(data, ['bodyEn', 'body_en', 'body', 'answerEn', 'answer']) ||
                    enField(data, ['bodyAr', 'body_ar', 'answerAr']);
                var bodyAr = arField(data, ['bodyAr', 'body_ar', 'answerAr']) ||
                    arField(data, ['bodyEn', 'body_en', 'body', 'answerEn', 'answer']) || bodyEn;

                if (!titleEn && !titleAr) return;

                var categoryText = data.category || data.topic || '';
                state.raw.push({
                    cat: normalizeCategory(categoryText, titleEn + ' ' + titleAr + ' ' + bodyEn + ' ' + bodyAr),
                    titleEn: titleEn || titleAr,
                    titleAr: titleAr || titleEn,
                    bodyEn: bodyEn || bodyAr,
                    bodyAr: bodyAr || bodyEn
                });
            });
        } catch (err) {
            console.warn('[FAQ] cms_content read failed:', err && err.message);
        }
        state.loaded = true;
        render();
    }

    load().catch(function (err) {
        console.error('[FAQ] load failed:', err);
        state.loaded = true;
        render();
    });

    window.addEventListener('danah-lang-change', function () {
        if (!state.loaded) return;
        render();
    });
})();
