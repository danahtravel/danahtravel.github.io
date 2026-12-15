/* ============================================================
   DANAH TRAVEL — MY BOOKINGS (Traveler Portal)
   Path: ./src/assets/js/my-bookings-client.js
   ------------------------------------------------------------------
   Data sources (all read-only for the traveler):
     • Itineraries  → confirmed bookings created by the payment webhook
     • payments     → transaction ledger (status, amount, reference)
     • reservation_requests → self-service requests still in review
   Cancellation is a REQUEST: it opens a support ticket routed to the
   concierge. Nothing is cancelled client-side.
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

    var msgEl = $('bookings-msg');
    var listEl = $('bookings-list');
    var emptyEl = $('bookings-empty');

    var state = {
        rows: [],
        tab: 'upcoming',
        user: null,
        db: null,
        pendingCancel: null
    };

    function showMsg(text, kind) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = 'form-msg mb-4 ' + (kind === 'ok' ? 'ok' : 'bad');
        msgEl.style.display = 'block';
    }
    function hideMsg() { if (msgEl) msgEl.style.display = 'none'; }

    /* ---------- Firebase plumbing ---------- */
    function waitForBridge(timeoutMs) {
        return new Promise(function (resolve) {
            var startedAt = Date.now();
            (function poll() {
                if (window.DanahFirebase && window.DanahFirebase.db && window.DanahFirebase.auth) {
                    return resolve(window.DanahFirebase);
                }
                if (Date.now() - startedAt > timeoutMs) return resolve(null);
                setTimeout(poll, 80);
            })();
        });
    }

    async function currentUserOnce(timeoutMs) {
        var bridge = await waitForBridge(timeoutMs || 8000);
        if (!bridge) return null;
        var auth = bridge.auth;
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

    /* ---------- Date helpers ---------- */
    function toDate(value) {
        if (!value) return null;
        if (typeof value.toDate === 'function') {
            try { return value.toDate(); } catch (_) { return null; }
        }
        if (typeof value === 'number') return new Date(value);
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

    function money(amount, currency) {
        var code = currency || T('checkout.currency', 'SAR');
        if (typeof amount !== 'number' || !isFinite(amount)) return '—';
        return code + ' ' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    /* ---------- Status vocabulary ---------- */
    var CANCELLED = ['CANCELLED', 'CANCELED', 'VOIDED', 'REFUNDED', 'REFUND'];
    var COMPLETED = ['COMPLETED', 'PAST', 'FULFILLED'];

    function classify(row) {
        var status = String(row.status || '').toUpperCase();
        if (CANCELLED.indexOf(status) !== -1) return 'cancelled';
        if (COMPLETED.indexOf(status) !== -1) return 'completed';
        var travelDate = row.travelDate;
        if (travelDate && travelDate.getTime() < Date.now() - 86400000) return 'completed';
        return 'upcoming';
    }

    function statusPill(kind, labelKey, fallback) {
        var tone = kind === 'cancelled' ? 'danger'
            : kind === 'completed' ? 'good'
            : 'info';
        return '<span class="status-pill ' + tone + '">' + esc(T(labelKey, fallback)) + '</span>';
    }

    function gatewayPill(status) {
        var raw = String(status || '').toUpperCase();
        var tone = 'gray';
        if (raw === 'CAPTURED' || raw === 'PAID' || raw === 'SALE') tone = 'good';
        else if (raw === 'PENDING' || raw === 'AUTHORIZED' || raw === 'INITIATED') tone = 'warn';
        else if (raw === 'FAILED') tone = 'danger';
        else if (raw === 'CANCELLED' || raw === 'CANCELED') tone = 'gray';
        var label = raw
            ? T('mybookings.pay.' + raw.toLowerCase(), raw)
            : T('mybookings.pay.none', 'No payment');
        return '<span class="status-pill ' + tone + '">' + esc(label) + '</span>';
    }

    /* ---------- Loading ---------- */
    async function loadRows(user) {
        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        var db = state.db;
        var rows = [];

        // 1. Confirmed bookings (Itineraries are the fulfilment record)
        try {
            var itinQ = mod.query(mod.collection(db, 'Itineraries'), mod.where('uid', '==', user.uid));
            var itinSnap = await mod.getDocs(itinQ);
            itinSnap.forEach(function (d) {
                var data = d.data() || {};
                rows.push({
                    id: d.id,
                    source: 'itinerary',
                    title: data.routeTitle || data.destination || T('mybookings.item.trip', 'Danah trip'),
                    airline: data.airlineName || '',
                    reference: data.paymentId || d.id,
                    status: data.status || 'CONFIRMED',
                    travelDate: toDate(data.departureDate || data.travelDate || data.startDate || data.createdAt),
                    createdAt: toDate(data.createdAt),
                    amount: null,
                    currency: null,
                    paymentStatus: null,
                    cancellable: true
                });
            });
        } catch (error) {
            console.warn('[MyBookings] Itineraries read failed:', error && error.message);
        }

        // 2. Payment ledger
        var paymentsByRef = {};
        try {
            var payQ = mod.query(mod.collection(db, 'payments'), mod.where('uid', '==', user.uid));
            var paySnap = await mod.getDocs(payQ);
            paySnap.forEach(function (d) {
                var data = d.data() || {};
                paymentsByRef[d.id] = data;
                if (!data.cartId) return;
                rows.push({
                    id: 'pay_' + d.id,
                    source: 'payment',
                    title: T('mybookings.item.payment', 'Booking payment'),
                    airline: '',
                    reference: d.id,
                    status: String(data.status || 'PENDING').toUpperCase(),
                    travelDate: toDate(data.createdAt),
                    createdAt: toDate(data.createdAt),
                    amount: typeof data.amount === 'number' ? data.amount : parseFloat(data.amount),
                    currency: data.currency || 'SAR',
                    paymentStatus: String(data.status || 'PENDING').toUpperCase(),
                    cancellable: false
                });
            });
        } catch (error) {
            console.warn('[MyBookings] payments read failed:', error && error.message);
        }

        // 3. Attach payment detail to itineraries that reference one
        rows.forEach(function (row) {
            if (row.source !== 'itinerary' || !row.reference) return;
            var pay = paymentsByRef[row.reference];
            if (!pay) return;
            row.paymentStatus = String(pay.status || '').toUpperCase();
            if (typeof pay.amount === 'number') row.amount = pay.amount;
            else if (pay.amount != null && !isNaN(parseFloat(pay.amount))) row.amount = parseFloat(pay.amount);
            row.currency = pay.currency || 'SAR';
        });

        // 4. Self-service requests still in review (best effort — may be denied by rules)
        try {
            var reqQ = mod.query(mod.collection(db, 'reservation_requests'), mod.where('uid', '==', user.uid));
            var reqSnap = await mod.getDocs(reqQ);
            reqSnap.forEach(function (d) {
                var data = d.data() || {};
                rows.push({
                    id: 'req_' + d.id,
                    source: 'request',
                    title: (data.requestDetails && data.requestDetails.destination)
                        || data.region
                        || T('mybookings.item.request', 'Reservation request'),
                    airline: '',
                    reference: d.id,
                    status: String(data.status || 'pending_review').toUpperCase(),
                    travelDate: toDate(data.createdAt),
                    createdAt: toDate(data.createdAt),
                    amount: null,
                    currency: null,
                    paymentStatus: null,
                    cancellable: false
                });
            });
        } catch (error) {
            // Expected when the traveler does not own these docs or rules deny listing.
            console.debug('[MyBookings] reservation_requests skipped:', error && error.message);
        }

        rows.sort(function (a, b) {
            var ta = (a.travelDate || a.createdAt || new Date(0)).getTime();
            var tb = (b.travelDate || b.createdAt || new Date(0)).getTime();
            return tb - ta;
        });

        return rows;
    }

    /* ---------- Rendering ---------- */
    function counts() {
        var out = { upcoming: 0, completed: 0, cancelled: 0 };
        state.rows.forEach(function (row) { out[classify(row)] += 1; });
        return out;
    }

    function renderTabs() {
        var c = counts();
        if ($('count-upcoming')) $('count-upcoming').textContent = c.upcoming;
        if ($('count-completed')) $('count-completed').textContent = c.completed;
        if ($('count-cancelled')) $('count-cancelled').textContent = c.cancelled;

        Array.prototype.forEach.call(document.querySelectorAll('.tab-btn'), function (btn) {
            var on = btn.dataset.tab === state.tab;
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
    }

    function rowHtml(row) {
        var kind = classify(row);
        var pill = row.source === 'payment'
            ? gatewayPill(row.paymentStatus || row.status)
            : statusPill(kind,
                kind === 'cancelled' ? 'mybookings.status.cancelled' : (kind === 'completed' ? 'mybookings.status.completed' : 'mybookings.status.confirmed'),
                kind === 'cancelled' ? 'Cancelled' : (kind === 'completed' ? 'Completed' : 'Confirmed'));

        var meta = [];
        if (row.airline) meta.push(esc(row.airline));
        if (row.travelDate) meta.push(esc(fmtDate(row.travelDate)));
        if (row.amount !== null && row.amount !== undefined && !isNaN(row.amount)) {
            meta.push('<strong style="color:var(--text-h);">' + esc(money(row.amount, row.currency)) + '</strong>');
        }

        var actions = '';
        if (row.source === 'itinerary' && kind === 'upcoming' && row.cancellable) {
            actions = '<button type="button" class="btn-outline cancel-btn" data-id="' + esc(row.id) +
                '" style="padding:6px 14px;font-size:.75rem;border-color:var(--red);color:var(--red);">' +
                '<i class="fas fa-ban me-1" aria-hidden="true"></i>' +
                '<span data-i18n="mybookings.cancelBtn">Request cancellation</span></button>';
        }
        if (row.paymentStatus) {
            actions += ' <span class="ms-1">' + gatewayPill(row.paymentStatus) + '</span>';
        }

        return '' +
            '<article class="booking-card">' +
              '<div class="d-flex flex-wrap justify-content-between gap-3">' +
                '<div style="min-width:220px;">' +
                  '<h2 class="h6 fw-bold mb-1" style="color:var(--text-h);font-family:var(--ff-head);">' + esc(row.title) + '</h2>' +
                  '<div style="font-size:.82rem;color:var(--text-muted);">' +
                    '<span data-i18n="mybookings.bookingRef">Booking reference</span>: ' +
                    '<strong style="color:var(--blue);word-break:break-all;">' + esc(row.reference) + '</strong>' +
                  '</div>' +
                  (meta.length ? '<div class="mt-1" style="font-size:.8rem;color:var(--text-muted);">' + meta.join(' · ') + '</div>' : '') +
                '</div>' +
                '<div class="d-flex flex-column align-items-end gap-2">' +
                  pill +
                  (actions ? '<div class="d-flex flex-wrap gap-2 justify-content-end">' + actions + '</div>' : '') +
                '</div>' +
              '</div>' +
            '</article>';
    }

    function render() {
        if (!listEl) return;
        var visible = state.rows.filter(function (row) { return classify(row) === state.tab; });

        if (!visible.length) {
            listEl.innerHTML = '';
            if (emptyEl) emptyEl.style.display = 'block';
        } else {
            if (emptyEl) emptyEl.style.display = 'none';
            listEl.innerHTML = visible.map(rowHtml).join('');
        }

        renderTabs();
        if (typeof window.applyTranslations === 'function') {
            // Re-apply so freshly injected data-i18n nodes translate immediately.
            window.applyTranslations(activeLang());
        }
    }

    /* ---------- Cancellation request ---------- */
    var modal = $('cancel-modal');

    function openCancelModal(id) {
        var row = state.rows.filter(function (r) { return r.id === id; })[0];
        if (!row) return;
        state.pendingCancel = row;
        if ($('cancel-ref')) $('cancel-ref').textContent = row.reference || row.id;
        if ($('cancel-trip')) $('cancel-trip').textContent = row.title || '—';
        if ($('cancel-reason')) $('cancel-reason').value = '';
        var m = $('cancel-msg');
        if (m) m.style.display = 'none';
        if (modal) {
            modal.style.display = 'block';
            var first = $('cancel-reason');
            if (first) try { first.focus(); } catch (_) {}
        }
    }

    function closeCancelModal() {
        if (modal) modal.style.display = 'none';
        state.pendingCancel = null;
    }

    async function submitCancellation(event) {
        event.preventDefault();
        var row = state.pendingCancel;
        if (!row || !state.user) return;

        var submitBtn = $('cancel-submit');
        var msg = $('cancel-msg');
        var reason = $('cancel-reason') ? $('cancel-reason').value.trim() : '';

        if (submitBtn) { submitBtn.disabled = true; submitBtn.setAttribute('aria-busy', 'true'); }

        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            await mod.addDoc(mod.collection(state.db, 'support_tickets'), {
                uid: state.user.uid,
                userEmail: state.user.email || '',
                category: 'cancellation',
                subject: 'booking_cancellation',
                priority: 'urgent',
                bookingId: row.id,
                bookingRef: row.reference || row.id,
                bookingTitle: row.title || '',
                message: reason || T('mybookings.cancel.noReason', 'Cancellation requested from the traveler portal.'),
                status: 'open',
                createdAt: mod.serverTimestamp()
            });

            if (msg) {
                msg.className = 'form-msg ok mb-3';
                msg.textContent = T('mybookings.cancel.success', 'Your cancellation request has been sent. A consultant will contact you shortly.');
                msg.style.display = 'block';
            }
            setTimeout(function () {
                closeCancelModal();
                showMsg(T('mybookings.cancel.success', 'Your cancellation request has been sent. A consultant will contact you shortly.'), 'ok');
            }, 1200);
        } catch (error) {
            console.error('[MyBookings] cancellation request failed:', error);
            if (msg) {
                msg.className = 'form-msg bad mb-3';
                msg.textContent = T('mybookings.cancel.error', 'We could not send the request. Please contact support directly.');
                msg.style.display = 'block';
            }
        } finally {
            if (submitBtn) { submitBtn.disabled = false; submitBtn.removeAttribute('aria-busy'); }
        }
    }

    /* ---------- Wiring ---------- */
    Array.prototype.forEach.call(document.querySelectorAll('.tab-btn'), function (btn) {
        btn.addEventListener('click', function () {
            state.tab = btn.dataset.tab || 'upcoming';
            render();
        });
    });

    if (listEl) {
        listEl.addEventListener('click', function (event) {
            var btn = event.target.closest('.cancel-btn');
            if (!btn) return;
            openCancelModal(btn.dataset.id);
        });
    }

    ['cancel-modal-close', 'cancel-modal-dismiss'].forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener('click', closeCancelModal);
    });

    if (modal) {
        modal.addEventListener('click', function (event) {
            if (event.target === modal) closeCancelModal();
        });
    }
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && modal && modal.style.display === 'block') closeCancelModal();
    });

    var cancelForm = $('cancel-form');
    if (cancelForm) cancelForm.addEventListener('submit', submitCancellation);

    window.addEventListener('danah-lang-change', function () { render(); });

    /* ---------- Boot ---------- */
    (async function boot() {
        hideMsg();
        var user = null;
        try {
            user = await currentUserOnce(8000);
        } catch (error) {
            console.warn('[MyBookings] auth resolution failed:', error && error.message);
        }

        if (!user) {
            window.location.replace('/login/?redirect=' + encodeURIComponent('/my_bookings/'));
            return;
        }

        state.user = user;
        var bridge = await waitForBridge(8000);
        state.db = bridge && bridge.db;

        if (!state.db) {
            if (listEl) {
                listEl.innerHTML = '<div class="form-msg bad">' +
                    T('mybookings.err.services', 'Bookings are temporarily unavailable. Please refresh the page.') +
                    '</div>';
            }
            return;
        }

        try {
            state.rows = await loadRows(user);
            render();
        } catch (error) {
            console.error('[MyBookings] load failed:', error);
            if (listEl) {
                listEl.innerHTML = '<div class="form-msg bad">' +
                    T('mybookings.err.load', 'We could not load your bookings. Please try again in a moment.') +
                    '</div>';
            }
        }
    })();
})();
