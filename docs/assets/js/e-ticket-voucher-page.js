/* ============================================================
   DANAH TRAVEL — E-TICKET / ITINERARY VOUCHER
   Path: ./src/assets/js/e-ticket-voucher-page.js
   ------------------------------------------------------------------
   Accepts  ?ref=<reference>  or  ?id=<docId>.
   Resolves the booking from `Itineraries` (fulfilment record written by
   the payment webhook) and/or `payments` (ledger). Both are owner-read
   only, so this page is auth-guarded.

   The barcode is a real Code 39 symbol rendered as DOM bars — no
   external library, and it prints correctly.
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

    /* ---------- Code 39 ---------- */
    // Each pattern is 9 elements (bar, space, bar, …) with n = narrow, w = wide.
    var CODE39 = {
        '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
        '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
        'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
        'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
        'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
        'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
        'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
        'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn'
    };

    // Characters we have verified patterns for. Anything else becomes '-',
    // so the bars always match the human-readable text underneath.
    function encodeCode39(value) {
        return String(value || '').toUpperCase().replace(/[^0-9A-Z\-. ]/g, '-');
    }

    function renderBarcode(container, value) {
        if (!container) return;

        var raw = encodeCode39(value);
        if (!raw) {
            container.innerHTML = '';
            return;
        }

        var payload = '*' + raw + '*'; // '*' is the Code 39 start/stop guard
        var narrow = 2;
        var wide = narrow * 3;
        var gap = narrow;
        var html = '';

        for (var i = 0; i < payload.length; i++) {
            var pattern = CODE39[payload[i]] || CODE39['-'];
            for (var j = 0; j < 9; j++) {
                var width = pattern[j] === 'w' ? wide : narrow;
                var isBar = (j % 2 === 0);
                html += '<span class="' + (isBar ? 'bar' : 'space') + '" style="width:' + width +
                    'px;flex:0 0 ' + width + 'px;"></span>';
            }
            // Inter-character gap stays narrow and blank.
            html += '<span class="space" style="width:' + gap + 'px;flex:0 0 ' + gap + 'px;"></span>';
        }

        container.innerHTML = html;
    }

    /* ---------- Helpers ---------- */
    function toDate(value) {
        if (!value) return null;
        if (typeof value.toDate === 'function') {
            try { return value.toDate(); } catch (_) { return null; }
        }
        if (typeof value === 'number') return new Date(value);
        var parsed = new Date(value);
        return isNaN(parsed.getTime()) ? null : parsed;
    }

    function fmtDate(value) {
        var date = toDate(value);
        if (!date) return '—';
        try {
            return date.toLocaleDateString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                day: '2-digit', month: 'short', year: 'numeric'
            });
        } catch (_) { return date.toLocaleDateString(); }
    }

    function fmtDateTime(value) {
        var date = toDate(value);
        if (!date) return '—';
        try {
            return date.toLocaleString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
            });
        } catch (_) { return date.toLocaleString(); }
    }

    function money(amount, currency) {
        var code = currency || T('checkout.currency', 'SAR');
        var num = parseFloat(amount);
        if (isNaN(num)) return '—';
        return code + ' ' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function statusTone(status) {
        var s = String(status || '').toUpperCase();
        if (['CONFIRMED', 'CAPTURED', 'PAID', 'ISSUED', 'COMPLETED'].indexOf(s) !== -1) {
            return { cls: '', key: 'eticket.status.confirmed', fb: 'Confirmed' };
        }
        if (['PENDING', 'AUTHORIZED', 'PROCESSING', 'INITIATED', 'REQUESTED'].indexOf(s) !== -1) {
            return { cls: 'warn', key: 'eticket.status.pending', fb: 'Pending' };
        }
        if (['CANCELLED', 'CANCELED', 'VOIDED', 'REFUNDED', 'FAILED', 'REJECTED'].indexOf(s) !== -1) {
            return { cls: 'danger', key: 'eticket.status.cancelled', fb: 'Cancelled' };
        }
        return { cls: 'gray', key: 'eticket.status.unknown', fb: 'On file' };
    }

    /* ---------- State ---------- */
    var state = { user: null, db: null, itinerary: null, payment: null, reference: '' };

    function setText(id, value) {
        var el = $(id);
        if (el) el.textContent = value;
    }

    /* ---------- Manifest ---------- */
    function manifestRows(itinerary, payment) {
        var source = itinerary || payment || {};
        var list = [];

        if (Array.isArray(source.passengers)) list = source.passengers;
        else if (Array.isArray(source.pilgrimsList)) list = source.pilgrimsList;
        else if (Array.isArray(source.manifest)) list = source.manifest;

        if (!list.length) {
            // Fall back to the signed-in traveller — never invent extra names.
            list = [{
                name: (state.user && (state.user.displayName || state.user.email)) || '—',
                type: 'ADT'
            }];
        }

        return list.map(function (person, index) {
            var name = person.name
                || person.fullName
                || [person.firstName, person.lastName].filter(Boolean).join(' ')
                || (typeof person === 'string' ? person : '');
            var type = person.type || person.passengerType || 'ADT';
            var doc = person.passport || person.passportNo || person.documentNo || '—';
            return '<tr>' +
                '<td><strong>' + esc(name || ('PAX ' + (index + 1))) + '</strong></td>' +
                '<td>' + esc(type) + '</td>' +
                '<td style="font-family:ui-monospace,monospace;">' + esc(doc) + '</td>' +
                '</tr>';
        }).join('');
    }

    /* ---------- Render ---------- */
    function render() {
        var itin = state.itinerary || {};
        var pay = state.payment || {};
        var merged = Object.assign({}, pay, itin);

        setText('et-ref', state.reference || '—');
        renderBarcode($('et-barcode'), state.reference);
        setText('et-barcode-text', state.reference ? encodeCode39(state.reference) : '—');

        var status = itin.status || pay.status || '';
        var tone = statusTone(status);
        var statusEl = $('et-status');
        if (statusEl) {
            statusEl.className = 'voucher-status ' + tone.cls;
            statusEl.textContent = T(tone.key, tone.fb);
        }

        setText('et-route', itin.routeTitle || itin.destination || merged.destination || '—');
        setText('et-airline', itin.airlineName || '—');
        setText('et-flightno', itin.flightNumber || '—');
        setText('et-cabin', itin.cabinClass || '—');
        setText('et-date', fmtDate(itin.departureDate || itin.travelDate || itin.createdAt || pay.createdAt));
        setText('et-destination', itin.destination || '—');

        var manifestEl = $('et-manifest');
        if (manifestEl) manifestEl.innerHTML = manifestRows(state.itinerary, state.payment);

        var amount = (typeof pay.amount === 'number') ? pay.amount : parseFloat(pay.amount);
        setText('et-amount', money(amount, pay.currency));
        setText('et-gateway', pay.status ? String(pay.status).toUpperCase() : '—');
        setText('et-issued', fmtDateTime(itin.createdAt || pay.createdAt));

        if ($('et-loading')) $('et-loading').style.display = 'none';
        if ($('et-missing')) $('et-missing').style.display = 'none';
        if ($('et-voucher')) $('et-voucher').style.display = 'block';

        if (typeof window.applyTranslations === 'function') window.applyTranslations(activeLang());
    }

    function showMissing() {
        if ($('et-loading')) $('et-loading').style.display = 'none';
        if ($('et-voucher')) $('et-voucher').style.display = 'none';
        if ($('et-missing')) $('et-missing').style.display = 'block';
    }

    /* ---------- Resolve ---------- */
    async function findBooking(mod, ref) {
        // 1. Itinerary by document id
        try {
            var itinSnap = await mod.getDoc(mod.doc(state.db, 'Itineraries', ref));
            if (itinSnap.exists()) return { itinerary: Object.assign({ id: itinSnap.id }, itinSnap.data()) };
        } catch (error) {
            console.debug('[ETicket] Itineraries doc read skipped:', error && error.message);
        }

        // 2. Payment by document id
        try {
            var paySnap = await mod.getDoc(mod.doc(state.db, 'payments', ref));
            if (paySnap.exists()) {
                var payment = Object.assign({ id: paySnap.id }, paySnap.data());
                var linked = await findItineraryByPayment(mod, payment.id);
                return { payment: payment, itinerary: linked };
            }
        } catch (error) {
            console.debug('[ETicket] payments doc read skipped:', error && error.message);
        }

        // 3. Itinerary whose paymentId matches
        var byPayment = await findItineraryByPayment(mod, ref);
        if (byPayment) return { itinerary: byPayment };

        // 4. Payment whose cartId matches
        try {
            var q = mod.query(mod.collection(state.db, 'payments'), mod.where('cartId', '==', ref), mod.limit(5));
            var snap = await mod.getDocs(q);
            if (!snap.empty) {
                var doc = snap.docs[0];
                var pay = Object.assign({ id: doc.id }, doc.data());
                var itin = await findItineraryByPayment(mod, pay.id);
                return { payment: pay, itinerary: itin };
            }
        } catch (error) {
            console.debug('[ETicket] payments cartId query skipped:', error && error.message);
        }

        return null;
    }

    async function findItineraryByPayment(mod, paymentId) {
        if (!paymentId) return null;
        try {
            var q = mod.query(
                mod.collection(state.db, 'Itineraries'),
                mod.where('paymentId', '==', paymentId),
                mod.limit(1)
            );
            var snap = await mod.getDocs(q);
            if (!snap.empty) {
                var doc = snap.docs[0];
                return Object.assign({ id: doc.id }, doc.data());
            }
        } catch (error) {
            console.debug('[ETicket] Itineraries paymentId query skipped:', error && error.message);
        }
        return null;
    }

    /* ---------- Auth ---------- */
    function waitForBridge(timeoutMs) {
        return new Promise(function (resolve) {
            var startedAt = Date.now();
            (function poll() {
                if (window.DanahFirebase && window.DanahFirebase.auth && window.DanahFirebase.db) {
                    return resolve(window.DanahFirebase);
                }
                if (Date.now() - startedAt > timeoutMs) return resolve(null);
                setTimeout(poll, 80);
            })();
        });
    }

    async function currentUserOnce(auth, timeoutMs) {
        if (auth.currentUser) return auth.currentUser;
        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
        return new Promise(function (resolve) {
            var settled = false;
            var timer = setTimeout(function () {
                if (settled) return;
                settled = true;
                try { unsub(); } catch (_) {}
                resolve(auth.currentUser || null);
            }, timeoutMs || 8000);
            var unsub = mod.onAuthStateChanged(auth, function (user) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                unsub();
                resolve(user || null);
            });
        });
    }

    /* ---------- Boot ---------- */
    (async function boot() {
        var params = new URLSearchParams(window.location.search);
        var rawRef = (params.get('ref') || params.get('id') || '').trim();
        state.reference = /^[A-Za-z0-9_.\-]{3,128}$/.test(rawRef) ? rawRef : '';

        if (!state.reference) {
            showMissing();
            return;
        }

        var bridge = await waitForBridge(8000);
        if (!bridge) {
            showMissing();
            return;
        }

        var user = null;
        try { user = await currentUserOnce(bridge.auth, 8000); } catch (_) {}

        if (!user) {
            var here = window.location.pathname + window.location.search;
            window.location.replace('/login/?redirect=' + encodeURIComponent(here));
            return;
        }

        state.user = user;
        state.db = bridge.db;

        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var found = await findBooking(mod, state.reference);

            if (!found) {
                showMissing();
                return;
            }

            state.itinerary = found.itinerary || null;
            state.payment = found.payment || null;

            // The reference shown is the one the traveller presented, unless the
            // booking carries its own payment reference.
            if (state.payment && state.payment.id) state.reference = state.payment.id;

            render();
        } catch (error) {
            console.error('[ETicket] resolution failed:', error);
            showMissing();
        }
    })();

    /* ---------- Wiring ---------- */
    var printBtn = $('et-print');
    if (printBtn) {
        printBtn.addEventListener('click', function () {
            try { window.print(); } catch (error) { console.warn('[ETicket] print failed:', error); }
        });
    }

    window.addEventListener('danah-lang-change', function () {
        if (state.itinerary || state.payment) render();
    });
})();
