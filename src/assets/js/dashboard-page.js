/* ============================================================
   DANAH TRAVEL — TRAVELER DASHBOARD (Command Center)
   Path: ./src/assets/js/dashboard-page.js
   ------------------------------------------------------------------
   Auth-gated route: unauthenticated visitors are sent to
   /login/?redirect=/dashboard/.

   Reads (owner-scoped):
     • Itineraries              → active itineraries + upcoming trips
     • reservation_requests     → pending self-service requests
     • payments                 → gateway ledger (SNB ePay / Moyasar PSP)
     • users/{uid}.danahpoints  → Danah Rewards balance + tier
     • visa_submissions         → visa & document status KPI
   ============================================================ */
(function () {
    'use strict';

    var DASH = {
        user: null,
        profile: null,
        points: 0,
        trips: [],
        requests: [],
        payments: [],
        visa: [],
        loaded: { trips: false, payments: false, visa: false },
        tripsError: false,
        paymentsError: false,
        visaError: false,
        activeTab: 'trips'
    };

    var $ = function (id) { return document.getElementById(id); };

    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function setText(id, value) {
        var el = $(id);
        if (el) el.textContent = value;
    }

    function activeLang() {
        try {
            var stored = localStorage.getItem('danah-lang');
            if (stored === 'ar' || stored === 'en') return stored;
        } catch (_) {}
        return document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
    }

    function toDate(value) {
        if (!value) return null;
        if (typeof value.toDate === 'function') {
            try { return value.toDate(); } catch (_) { return null; }
        }
        if (value instanceof Date) return value;
        if (typeof value === 'number') {
            var fromNumber = new Date(value);
            return isNaN(fromNumber.getTime()) ? null : fromNumber;
        }
        var parsed = new Date(value);
        return isNaN(parsed.getTime()) ? null : parsed;
    }

    function toMillis(value) {
        var date = toDate(value);
        return date ? date.getTime() : 0;
    }

    function fmtDate(value) {
        var date = toDate(value);
        if (!date) return '—';
        try {
            return date.toLocaleDateString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                day: '2-digit', month: 'short', year: 'numeric'
            });
        } catch (_) {
            return date.toLocaleDateString();
        }
    }

    function formatAmount(value) {
        var num = typeof value === 'number' ? value : parseFloat(value);
        if (isNaN(num)) return '—';
        return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function parsePoints(profile) {
        if (!profile) return 0;
        var raw = (profile.danahpoints !== undefined && profile.danahpoints !== null)
            ? profile.danahpoints
            : profile.danahPoints;
        var num = typeof raw === 'number' ? raw : parseFloat(raw);
        return isNaN(num) ? 0 : num;
    }

    function sortByCreatedDesc(a, b) {
        return toMillis(b && b.createdAt) - toMillis(a && a.createdAt);
    }

    /* ---------- Auth guard ---------- */
    document.addEventListener('DOMContentLoaded', function () {
        wireStaticHandlers();
        initTabs();
        initDashSidebar();
        checkAuth();

        window.addEventListener('danah-lang-change', function () {
            if (!DASH.user) return;
            renderHeader();
            renderKpis();
            if (DASH.tripsError) renderTripsError();
            else if (DASH.loaded.trips) renderTrips();
            if (DASH.paymentsError) renderPaymentsError();
            else if (DASH.loaded.payments) renderPayments();
        });
    });

    function checkAuth() {
        if (!window.DanahAPI || !window.DanahAPI.onAuthChange) {
            setTimeout(checkAuth, 50);
            return;
        }

        window.DanahAPI.onAuthChange(async function (user) {
            if (!user) {
                window.location.replace('/login/?redirect=/dashboard/');
                return;
            }

            var role = 'customer';
            try {
                role = await window.DanahAPI.getUserRole(user.uid);
            } catch (error) {
                console.warn('[Dashboard] role check failed:', error && error.message);
            }
            if (role === 'admin') {
                window.location.replace('/admin/');
                return;
            }

            if (DASH.user && DASH.user.uid === user.uid) return;
            bootDashboard(user);
        });
    }

    /* ---------- Static handlers ---------- */
    function wireStaticHandlers() {
        var logoutBtn = $('btn-logout');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', function (event) {
                event.preventDefault();
                if (window.DanahAPI && typeof window.DanahAPI.logout === 'function') {
                    window.DanahAPI.logout();
                } else {
                    window.location.replace('/login/');
                }
            });
        }

        var avatarInput = $('avatar-input');
        if (avatarInput) {
            avatarInput.addEventListener('change', function (event) {
                var file = event.target.files && event.target.files[0];
                if (file) handleAvatarUpload(file);
                event.target.value = '';
            });
        }

        window.addEventListener('hashchange', handleHash);
    }

    /* ---------- Dashboard hydration ---------- */
    async function bootDashboard(user) {
        DASH.user = user;
        DASH.profile = {};

        try {
            if (window.DanahAPI && typeof window.DanahAPI.getUserProfile === 'function') {
                DASH.profile = (await window.DanahAPI.getUserProfile(user.uid)) || {};
            }
        } catch (error) {
            console.warn('[Dashboard] profile load failed:', error && error.message);
        }

        DASH.points = parsePoints(DASH.profile);
        hydrateAvatar();
        renderHeader();
        renderKpis();

        await Promise.all([
            loadTrips(user),
            loadPayments(user),
            loadVisaDocs(user)
        ]);
    }

    function hydrateAvatar() {
        var img = $('profile-avatar-img');
        if (img && DASH.profile && DASH.profile.avatarUrl) {
            img.src = DASH.profile.avatarUrl;
        }
    }

    function resolveName() {
        if (DASH.profile && DASH.profile.fullName) return String(DASH.profile.fullName);
        if (DASH.profile && DASH.profile.displayName) return String(DASH.profile.displayName);
        if (DASH.user && DASH.user.displayName) return String(DASH.user.displayName);
        var email = (DASH.user && DASH.user.email) || '';
        var prefix = email.split('@')[0] || '';
        if (!prefix) return window.danahT('dash2.travelerFallback', 'Traveler');
        return prefix.charAt(0).toUpperCase() + prefix.slice(1);
    }

    function isUserVerified() {
        if (DASH.user && DASH.user.emailVerified === true) return true;
        var p = DASH.profile || {};
        return p.emailVerified === true || p.verified === true || p.verificationStatus === 'verified';
    }

    function renderHeader() {
        if (!DASH.user) return;

        var nameEl = $('dash-profile-name');
        if (nameEl) {
            nameEl.removeAttribute('data-i18n');
            nameEl.textContent = resolveName();
        }

        var emailEl = $('dash-profile-email');
        if (emailEl) emailEl.textContent = DASH.user.email || '—';

        var verified = isUserVerified();
        var pill = $('dash-verified-pill');
        var vIcon = $('dash-verified-icon');
        var vText = $('dash-verified-text');
        if (pill) {
            pill.hidden = false;
            pill.className = 'dash-pill ' + (verified ? 'is-success' : 'is-warn');
        }
        if (vIcon) {
            vIcon.className = 'fas ' + (verified ? 'fa-circle-check' : 'fa-clock') + ' me-1';
        }
        if (vText) {
            if (verified) {
                vText.setAttribute('data-i18n', 'dash2.verified');
                vText.textContent = window.danahT('dash2.verified', 'Verified');
            } else {
                vText.setAttribute('data-i18n', 'dash2.unverified');
                vText.textContent = window.danahT('dash2.unverified', 'Not verified');
            }
        }

        var tierBadge = $('dash-tier-badge');
        var tierNameEl = $('dash-tier-name');
        var tierIconEl = $('dash-tier-icon');

        if (DASH.points >= 15000) {
            if (tierBadge) tierBadge.className = 'dash-pill is-tier is-platinum';
            if (tierIconEl) tierIconEl.className = 'fas fa-gem';
            if (tierNameEl) {
                tierNameEl.setAttribute('data-i18n', 'loyalty.tier.platinum');
                tierNameEl.textContent = window.danahT('loyalty.tier.platinum', 'Platinum');
            }
        } else if (DASH.points >= 5000) {
            if (tierBadge) tierBadge.className = 'dash-pill is-tier is-gold';
            if (tierIconEl) tierIconEl.className = 'fas fa-medal';
            if (tierNameEl) {
                tierNameEl.setAttribute('data-i18n', 'loyalty.tier.gold');
                tierNameEl.textContent = window.danahT('loyalty.tier.gold', 'Gold');
            }
        } else {
            if (tierBadge) tierBadge.className = 'dash-pill is-tier is-explorer';
            if (tierIconEl) tierIconEl.className = 'fas fa-compass';
            if (tierNameEl) {
                tierNameEl.setAttribute('data-i18n', 'loyalty.tier.explorer');
                tierNameEl.textContent = window.danahT('loyalty.tier.explorer', 'Explorer');
            }
        }
    }

    /* ---------- KPI cards ---------- */
    function renderKpis() {
        if (!DASH.user) return;

        setText('stat-points', DASH.points.toLocaleString('en-US'));

        if (DASH.loaded.trips) {
            var activeCount = DASH.trips.filter(function (item) {
                var status = String(item.status || 'CONFIRMED').toUpperCase();
                return ['CANCELLED', 'CANCELED', 'VOIDED', 'REFUNDED', 'COMPLETED', 'ARCHIVED'].indexOf(status) === -1;
            }).length;
            setText('kpi-active-trips', String(activeCount));
        } else {
            setText('kpi-active-trips', '—');
        }

        if (DASH.loaded.payments) {
            var paidCount = DASH.payments.filter(function (payment) {
                return String(payment.status || '').toUpperCase() === 'CAPTURED';
            }).length;
            setText('kpi-paid-bookings', String(paidCount));
        } else {
            setText('kpi-paid-bookings', '—');
        }

        var visaSub = $('kpi-visa-sub');
        if (DASH.loaded.visa) {
            var total = DASH.visa.length;
            setText('kpi-visa-status', String(total));
            if (visaSub) {
                visaSub.removeAttribute('data-i18n');
                if (total === 0) {
                    visaSub.textContent = window.danahT('dash2.visa.none', 'No documents on file');
                } else {
                    var approved = 0;
                    var rejected = 0;
                    DASH.visa.forEach(function (doc) {
                        var status = String(doc.status || 'pending').toLowerCase();
                        if (status === 'approved' || status === 'verified') approved += 1;
                        else if (status === 'rejected' || status === 'declined') rejected += 1;
                    });
                    var pending = Math.max(0, total - approved - rejected);
                    if (pending > 0) {
                        visaSub.textContent = window.danahT('dash2.visa.pendingCount', '{count} pending review')
                            .replace('{count}', String(pending));
                    } else if (rejected > 0) {
                        visaSub.textContent = window.danahT('dash2.visa.rejectedCount', '{count} rejected')
                            .replace('{count}', String(rejected));
                    } else {
                        visaSub.textContent = window.danahT('dash2.visa.allApproved', 'All documents approved');
                    }
                }
            }
        } else if (DASH.visaError) {
            setText('kpi-visa-status', '—');
            if (visaSub) {
                visaSub.removeAttribute('data-i18n');
                visaSub.textContent = window.danahT('dash2.unavailable', 'Unavailable');
            }
        }
    }

    /* ---------- Firestore loaders ---------- */
    async function loadTrips(user) {
        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var db = window.DanahFirebase && window.DanahFirebase.db;
            if (!db) throw new Error('Firestore unavailable');

            var itinSnap = await mod.getDocs(
                mod.query(mod.collection(db, 'Itineraries'), mod.where('uid', '==', user.uid))
            );
            var itineraries = [];
            itinSnap.forEach(function (doc) {
                itineraries.push(Object.assign({ id: doc.id }, doc.data() || {}));
            });
            itineraries.sort(sortByCreatedDesc);
            DASH.trips = itineraries;

            try {
                var reqSnap = await mod.getDocs(
                    mod.query(mod.collection(db, 'reservation_requests'), mod.where('uid', '==', user.uid))
                );
                var requests = [];
                reqSnap.forEach(function (doc) {
                    requests.push(Object.assign({ id: doc.id }, doc.data() || {}));
                });
                requests.sort(sortByCreatedDesc);
                DASH.requests = requests;
            } catch (reqError) {
                console.warn('[Dashboard] reservation_requests skipped:', reqError && reqError.message);
                DASH.requests = [];
            }

            DASH.loaded.trips = true;
            DASH.tripsError = false;
            renderTrips();
            renderKpis();
        } catch (error) {
            console.error('[Dashboard] trips load failed:', error);
            DASH.loaded.trips = false;
            DASH.tripsError = true;
            renderTripsError();
            renderKpis();
        }
    }

    async function loadPayments(user) {
        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var db = window.DanahFirebase && window.DanahFirebase.db;
            if (!db) throw new Error('Firestore unavailable');

            var snap = await mod.getDocs(
                mod.query(mod.collection(db, 'payments'), mod.where('uid', '==', user.uid))
            );
            var payments = [];
            snap.forEach(function (doc) {
                payments.push(Object.assign({ id: doc.id }, doc.data() || {}));
            });
            payments.sort(sortByCreatedDesc);
            DASH.payments = payments;
            DASH.loaded.payments = true;
            DASH.paymentsError = false;
            renderPayments();
            renderKpis();
        } catch (error) {
            console.error('[Dashboard] payments load failed:', error);
            DASH.loaded.payments = false;
            DASH.paymentsError = true;
            renderPaymentsError();
            renderKpis();
        }
    }

    async function loadVisaDocs(user) {
        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var db = window.DanahFirebase && window.DanahFirebase.db;
            if (!db) throw new Error('Firestore unavailable');

            var snap = await mod.getDocs(
                mod.query(mod.collection(db, 'visa_submissions'), mod.where('uid', '==', user.uid))
            );
            var docs = [];
            snap.forEach(function (doc) {
                docs.push(Object.assign({ id: doc.id }, doc.data() || {}));
            });
            DASH.visa = docs;
            DASH.loaded.visa = true;
            DASH.visaError = false;
        } catch (error) {
            console.warn('[Dashboard] visa_submissions skipped:', error && error.message);
            DASH.visa = [];
            DASH.loaded.visa = false;
            DASH.visaError = true;
        }
        renderKpis();
    }

    /* ---------- Upcoming Trips ---------- */
    function tripStatusMeta(rawStatus, fallback) {
        var s = String(rawStatus || '').toUpperCase().replace(/[\s-]+/g, '_');
        if (s === 'CANCELLED' || s === 'CANCELED' || s === 'VOIDED' || s === 'REFUNDED') {
            return { label: window.danahT('dash2.status.cancelled', 'Cancelled'), cls: 'is-danger' };
        }
        if (s === 'COMPLETED' || s === 'ARCHIVED') {
            return { label: window.danahT('dash2.status.completed', 'Completed'), cls: 'is-muted' };
        }
        if (s === 'PROCESSING' || s === 'IN_PROCESS') {
            return { label: window.danahT('dash2.status.processing', 'Processing'), cls: 'is-warn' };
        }
        if (s === 'PENDING_REVIEW' || s === 'UNDER_REVIEW' || s === 'REVIEW') {
            return { label: window.danahT('dash2.status.review', 'Under review'), cls: 'is-warn' };
        }
        if (s === 'PENDING') {
            return { label: window.danahT('dash2.status.pending', 'Pending'), cls: 'is-warn' };
        }
        if (s === 'NEW' || s === 'OPEN') {
            return { label: window.danahT('dash2.status.new', 'New request'), cls: 'is-info' };
        }
        if (s === 'APPROVED') {
            return { label: window.danahT('dash2.status.approved', 'Approved'), cls: 'is-success' };
        }
        if (s === 'REJECTED' || s === 'DECLINED') {
            return { label: window.danahT('dash2.status.rejected', 'Rejected'), cls: 'is-danger' };
        }
        if (s === 'CONFIRMED' || s === 'ISSUED') {
            return { label: window.danahT('dash2.status.confirmed', 'Confirmed'), cls: 'is-success' };
        }
        if (!s) {
            return { label: window.danahT(fallback.key, fallback.fallback), cls: fallback.cls };
        }
        return { label: s, cls: 'is-info' };
    }

    function renderTripsError() {
        var container = $('itineraries-container');
        if (!container) return;
        container.innerHTML =
            '<div class="dash-empty">' +
              '<i class="fas fa-triangle-exclamation mb-3" style="font-size:2rem;color:var(--amber);" aria-hidden="true"></i>' +
              '<p class="mb-0" style="color:var(--text-muted);">' +
                esc(window.danahT('dash2.trips.error', 'We could not load your trips right now.')) +
              '</p>' +
            '</div>';
    }

    function renderTrips() {
        var container = $('itineraries-container');
        if (!container) return;

        var rows = [];
        DASH.trips.forEach(function (item) {
            rows.push({ type: 'itinerary', data: item, at: toMillis(item.createdAt) });
        });
        DASH.requests.forEach(function (item) {
            rows.push({ type: 'request', data: item, at: toMillis(item.createdAt) });
        });
        rows.sort(function (a, b) { return b.at - a.at; });

        setText('tab-trips-count', String(rows.length));

        if (rows.length === 0) {
            container.innerHTML =
                '<div class="dash-empty">' +
                  '<i class="fas fa-suitcase-rolling mb-3" style="font-size:2.2rem;color:var(--text-muted);opacity:.6;" aria-hidden="true"></i>' +
                  '<h3 class="h6 fw-bold" style="color:var(--text-h);">' +
                    esc(window.danahT('dash2.trips.emptyTitle', 'No upcoming trips yet')) +
                  '</h3>' +
                  '<p style="color:var(--text-muted);font-size:.85rem;margin-bottom:14px;">' +
                    esc(window.danahT('dash2.trips.emptyDesc', 'When you book a package or request a trip, it will appear here.')) +
                  '</p>' +
                  '<a href="/product_room/" class="btn-blue" style="padding:8px 16px;font-size:.8rem;">' +
                    '<i class="fas fa-box-open me-1" aria-hidden="true"></i>' +
                    '<span>' + esc(window.danahT('dash2.action.packages', 'Explore Packages')) + '</span>' +
                  '</a>' +
                '</div>';
            return;
        }

        container.innerHTML = rows.map(tripRowHtml).join('');
    }

    function tripRowHtml(row) {
        var d = row.data || {};
        var isRequest = row.type === 'request';
        var title = '';
        var meta = '';
        var ref = '';
        var status;
        var typePill = '';
        var timesHtml = '';
        var ticketHtml = '';

        if (isRequest) {
            title = d.destination ||
                (d.requestDetails && d.requestDetails.destination) ||
                d.packageType ||
                window.danahT('dash2.trips.requestBadge', 'Reservation Request');

            var reqBits = [];
            if (d.packageType) reqBits.push(String(d.packageType));
            if (d.travelDate) reqBits.push(fmtDate(d.travelDate));
            meta = reqBits.join(' · ');
            ref = d.id || '—';
            status = tripStatusMeta(d.status, {
                key: 'dash2.status.new',
                fallback: 'New request',
                cls: 'is-info'
            });
            typePill = '<span class="dash-pill is-muted">' +
                esc(window.danahT('dash2.trips.requestBadge', 'Reservation Request')) +
                '</span>';
        } else {
            title = d.routeTitle || d.destination ||
                [d.origin, d.destination].filter(Boolean).join(' → ') ||
                window.danahT('dash2.trips.routeFallback', 'Trip details');

            var bits = [];
            if (d.airlineName) bits.push(String(d.airlineName));
            if (d.flightNumber) bits.push(String(d.flightNumber));
            if (d.cabinClass) bits.push(String(d.cabinClass));
            meta = bits.join(' · ');

            ref = d.paymentId || d.id || '—';
            status = tripStatusMeta(d.status, {
                key: 'dash2.status.confirmed',
                fallback: 'Confirmed',
                cls: 'is-success'
            });

            timesHtml =
                '<div class="dash-trip-times">' +
                  '<div><span>' + esc(window.danahT('dash2.trips.departure', 'Departure')) + '</span>' +
                    '<strong>' + esc(d.departureTime || '—') + '</strong></div>' +
                  '<div><span>' + esc(window.danahT('dash2.trips.arrival', 'Arrival')) + '</span>' +
                    '<strong>' + esc(d.arrivalTime || '—') + '</strong></div>' +
                '</div>';

            var statusNorm = String(d.status || 'CONFIRMED').toUpperCase();
            var isCancelled = ['CANCELLED', 'CANCELED', 'VOIDED', 'REFUNDED'].indexOf(statusNorm) !== -1;
            if (!isCancelled && d.id) {
                ticketHtml =
                    '<div class="dash-trip-actions">' +
                      '<a class="btn-outline" href="/e_ticket_voucher/?ref=' + encodeURIComponent(d.id) + '">' +
                        '<i class="fas fa-ticket me-1" aria-hidden="true"></i>' +
                        '<span>' + esc(window.danahT('dash2.trips.viewTicket', 'View E-Ticket')) + '</span>' +
                      '</a>' +
                    '</div>';
            }
        }

        return '' +
            '<article class="dash-trip-card">' +
              '<div class="dash-trip-main">' +
                '<div class="dash-trip-icon' + (isRequest ? ' is-request' : '') + '" aria-hidden="true">' +
                  '<i class="fas ' + (isRequest ? 'fa-calendar-check' : 'fa-plane-departure') + '"></i>' +
                '</div>' +
                '<div class="dash-trip-info">' +
                  '<div class="dash-trip-top">' +
                    '<h3 class="dash-trip-title">' + esc(title) + '</h3>' +
                    typePill +
                    '<span class="dash-pill ' + status.cls + '">' + esc(status.label) + '</span>' +
                  '</div>' +
                  (meta ? '<p class="dash-trip-meta">' + esc(meta) + '</p>' : '') +
                  '<div class="dash-trip-ref">' +
                    esc(window.danahT('dash2.trips.reference', 'Reference')) +
                    ': <strong>' + esc(ref) + '</strong>' +
                  '</div>' +
                  timesHtml +
                '</div>' +
              '</div>' +
              ticketHtml +
            '</article>';
    }

    /* ---------- Payments & Invoices ---------- */
    function gatewayMeta(payment) {
        var raw = String(payment.gateway || payment.paymentGateway || payment.provider || '').toLowerCase();
        if (raw.indexOf('snb') !== -1 || raw.indexOf('mpgs') !== -1) {
            return {
                label: window.danahT('checkout.gateway.snb', 'SNB ePay — Saudi National Bank'),
                cls: 'is-ngenius',
                icon: 'fa-building-columns'
            };
        }
        if (raw.indexOf('ngenius') !== -1 || raw.indexOf('n-genius') !== -1 || payment.ngeniusOrderReference) {
            return {
                label: window.danahT('checkout.gateway.ngenius', 'N-Genius Arabia'),
                cls: 'is-ngenius',
                icon: 'fa-bolt'
            };
        }
        if (raw.indexOf('moyasar') !== -1 || payment.moyasarInvoiceId || !raw) {
            return {
                label: window.danahT('checkout.gateway.activeMoyasar', 'Moyasar — SNB ePay PSP'),
                cls: 'is-moyasar',
                icon: 'fa-credit-card'
            };
        }
        return {
            label: window.danahT('dash2.pay.card', 'Card payment'),
            cls: 'is-moyasar',
            icon: 'fa-credit-card'
        };
    }

    function paymentStatusMeta(rawStatus) {
        var s = String(rawStatus || '').toUpperCase();
        if (s === 'CAPTURED' || s === 'PAID' || s === 'SALE' || s === 'PURCHASED') {
            return { label: window.danahT('dash2.status.paid', 'Paid'), cls: 'is-success' };
        }
        if (s === 'PENDING' || s === 'INITIATED' || s === 'CREATED') {
            return { label: window.danahT('dash2.status.pending', 'Pending'), cls: 'is-warn' };
        }
        if (s === 'AUTHORIZED' || s === 'AUTHORISED') {
            return { label: window.danahT('dash2.status.authorised', 'Authorised'), cls: 'is-info' };
        }
        if (s === 'FAILED' || s === 'DECLINED' || s === 'VOID') {
            return { label: window.danahT('dash2.status.failed', 'Payment failed'), cls: 'is-danger' };
        }
        if (s === 'CANCELLED' || s === 'CANCELED') {
            return { label: window.danahT('dash2.status.cancelled', 'Cancelled'), cls: 'is-muted' };
        }
        if (s === 'REFUNDED') {
            return { label: window.danahT('dash2.status.refunded', 'Refunded'), cls: 'is-info' };
        }
        return {
            label: s || window.danahT('dash2.status.pending', 'Pending'),
            cls: 'is-muted'
        };
    }

    function renderPaymentsError() {
        var tbody = $('invoices-tbody');
        if (!tbody) return;
        tbody.innerHTML =
            '<tr><td colspan="5" class="text-center py-4" style="color:var(--text-muted);">' +
              esc(window.danahT('dash2.payments.error', 'We could not load your payments right now.')) +
            '</td></tr>';
    }

    function renderPayments() {
        var tbody = $('invoices-tbody');
        if (!tbody) return;

        setText('tab-payments-count', String(DASH.payments.length));

        if (DASH.payments.length === 0) {
            tbody.innerHTML =
                '<tr><td colspan="5" class="text-center py-4">' +
                  '<div class="dash-empty" style="border:none;background:transparent;padding:28px 12px;">' +
                    '<i class="fas fa-receipt mb-3" style="font-size:2rem;color:var(--text-muted);opacity:.6;" aria-hidden="true"></i>' +
                    '<h3 class="h6 fw-bold" style="color:var(--text-h);">' +
                      esc(window.danahT('dash2.payments.emptyTitle', 'No payments yet')) +
                    '</h3>' +
                    '<p style="color:var(--text-muted);font-size:.85rem;margin-bottom:14px;">' +
                      esc(window.danahT('dash2.payments.emptyDesc', 'Your payment receipts will appear here after your first booking.')) +
                    '</p>' +
                    '<a href="/product_room/" class="btn-blue" style="padding:8px 16px;font-size:.8rem;">' +
                      '<i class="fas fa-box-open me-1" aria-hidden="true"></i>' +
                      '<span>' + esc(window.danahT('dash2.action.packages', 'Explore Packages')) + '</span>' +
                    '</a>' +
                  '</div>' +
                '</td></tr>';
            return;
        }

        var labelRef = window.danahT('dash2.pay.ref', 'Reference');
        var labelGateway = window.danahT('dash2.pay.gateway', 'Gateway');
        var labelDate = window.danahT('dash2.pay.date', 'Date');
        var labelAmount = window.danahT('dash2.pay.amount', 'Amount');
        var labelStatus = window.danahT('dash2.pay.status', 'Status');

        var html = '';
        DASH.payments.forEach(function (payment) {
            var gw = gatewayMeta(payment);
            var st = paymentStatusMeta(payment.status);
            var ref = payment.merchantOrderReference || payment.id || '—';
            var dateStr = payment.createdAt ? fmtDate(payment.createdAt) : '—';
            var currency = payment.currency || 'SAR';
            var amount = formatAmount(payment.amount);

            html +=
                '<tr>' +
                  '<td data-label="' + esc(labelRef) + '">' +
                    '<strong style="color:var(--blue);word-break:break-all;">' + esc(ref) + '</strong>' +
                  '</td>' +
                  '<td data-label="' + esc(labelGateway) + '">' +
                    '<span class="dash-badge-gateway ' + gw.cls + '">' +
                      '<i class="fas ' + gw.icon + ' me-1" aria-hidden="true"></i>' +
                      esc(gw.label) +
                    '</span>' +
                  '</td>' +
                  '<td data-label="' + esc(labelDate) + '">' + esc(dateStr) + '</td>' +
                  '<td data-label="' + esc(labelAmount) + '">' +
                    '<span class="dash-amount">' + esc(currency) + ' ' + esc(amount) + '</span>' +
                  '</td>' +
                  '<td data-label="' + esc(labelStatus) + '">' +
                    '<span class="dash-pill ' + st.cls + '">' + esc(st.label) + '</span>' +
                  '</td>' +
                '</tr>';
        });
        tbody.innerHTML = html;
    }

    /* ---------- Dashboard sidebar / mobile drawer ---------- */
    function syncDashSidebar(name) {
        Array.prototype.forEach.call(document.querySelectorAll('.dash-sidebar-link[data-dash-nav]'), function (link) {
            var active = link.getAttribute('data-dash-nav') === name;
            link.classList.toggle('is-active', active);
            if (active) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
    }

    function initDashSidebar() {
        var sidebar = $('dash-sidebar');
        var toggle = $('dash-sidebar-toggle');
        var closeBtn = $('dash-sidebar-close');
        var overlayEl = $('dash-sidebar-overlay');
        if (!sidebar) return;

        function focusables() {
            return Array.prototype.slice.call(sidebar.querySelectorAll(
                'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )).filter(function (el) { return el.offsetParent !== null; });
        }

        function isDrawerLayout() {
            return window.innerWidth <= 1023;
        }

        function setOpen(open) {
            sidebar.classList.toggle('is-open', open);
            sidebar.setAttribute('data-open', open ? 'true' : 'false');
            sidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
            if (overlayEl) overlayEl.classList.toggle('is-active', open);
            if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            document.body.classList.toggle('dash-sidebar-open', open);
            document.body.style.overflow = open ? 'hidden' : '';
            if (open) {
                var items = focusables();
                if (items.length) setTimeout(function () { items[0].focus(); }, 60);
            } else if (toggle && isDrawerLayout()) {
                toggle.focus();
            }
        }

        function syncViewportState() {
            if (isDrawerLayout()) {
                var open = sidebar.classList.contains('is-open');
                if (!open) {
                    sidebar.classList.remove('is-open');
                    sidebar.setAttribute('aria-hidden', 'true');
                    sidebar.setAttribute('data-open', 'false');
                    if (overlayEl) overlayEl.classList.remove('is-active');
                    if (toggle) toggle.setAttribute('aria-expanded', 'false');
                    document.body.classList.remove('dash-sidebar-open');
                    document.body.style.overflow = '';
                }
            } else {
                sidebar.classList.remove('is-open');
                sidebar.setAttribute('aria-hidden', 'false');
                sidebar.setAttribute('data-open', 'true');
                if (overlayEl) overlayEl.classList.remove('is-active');
                if (toggle) toggle.setAttribute('aria-expanded', 'false');
                document.body.classList.remove('dash-sidebar-open');
                document.body.style.overflow = '';
            }
        }

        if (toggle) {
            toggle.addEventListener('click', function () {
                setOpen(!sidebar.classList.contains('is-open'));
            });
        }
        if (closeBtn) closeBtn.addEventListener('click', function () { setOpen(false); });
        if (overlayEl) overlayEl.addEventListener('click', function () { setOpen(false); });

        sidebar.querySelectorAll('.dash-sidebar-link').forEach(function (link) {
            link.addEventListener('click', function () {
                if (isDrawerLayout()) setOpen(false);
            });
        });

        window.addEventListener('resize', function () {
            clearTimeout(initDashSidebar._resizeTimer);
            initDashSidebar._resizeTimer = setTimeout(syncViewportState, 120);
        });

        document.addEventListener('keydown', function (e) {
            var open = sidebar.classList.contains('is-open');
            if (e.key === 'Escape' && open) {
                e.preventDefault();
                setOpen(false);
                return;
            }
            if (e.key === 'Tab' && open) {
                var items = focusables();
                if (!items.length) return;
                var first = items[0];
                var last = items[items.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        });

        syncDashSidebar(DASH.activeTab || 'trips');
        syncViewportState();
    }

    /* ---------- Tabs ---------- */
    function initTabs() {
        var tabs = document.querySelectorAll('.dash-tab[data-tab]');
        Array.prototype.forEach.call(tabs, function (tab) {
            tab.addEventListener('click', function () {
                activateTab(tab.getAttribute('data-tab') || 'trips', true);
            });
        });
        handleHash();
    }

    function activateTab(name, updateHash) {
        if (['trips', 'payments', 'shortcuts'].indexOf(name) === -1) name = 'trips';
        DASH.activeTab = name;

        Array.prototype.forEach.call(document.querySelectorAll('.dash-tab[data-tab]'), function (tab) {
            var active = tab.getAttribute('data-tab') === name;
            tab.classList.toggle('is-active', active);
            tab.setAttribute('aria-selected', active ? 'true' : 'false');
            tab.setAttribute('tabindex', active ? '0' : '-1');
        });

        Array.prototype.forEach.call(document.querySelectorAll('.dash-panel[data-panel]'), function (panel) {
            panel.hidden = panel.getAttribute('data-panel') !== name;
        });

        syncDashSidebar(name);

        if (updateHash) {
            var hash = name === 'payments' ? '#invoices' : (name === 'shortcuts' ? '#shortcuts' : '#trips');
            try {
                if (window.history && typeof window.history.replaceState === 'function') {
                    window.history.replaceState(null, '', hash);
                }
            } catch (_) {}
        }
    }

    function handleHash() {
        var hash = String(window.location.hash || '').toLowerCase();
        if (hash === '#invoices' || hash === '#payments' || hash === '#payment-history') {
            activateTab('payments', false);
        } else if (hash === '#rewards' || hash === '#shortcuts') {
            activateTab('shortcuts', false);
        } else if (hash === '#trips') {
            activateTab('trips', false);
        }
    }

    /* ---------- Avatar upload ---------- */
    async function handleAvatarUpload(file) {
        var user = DASH.user || (window.DanahFirebase && window.DanahFirebase.auth && window.DanahFirebase.auth.currentUser);
        if (!user) return;

        var img = $('profile-avatar-img');
        try {
            if (img) img.style.opacity = '0.5';

            var storageMod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js');
            var firestoreMod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var storage = window.DanahFirebase.storage;
            var db = window.DanahFirebase.db;

            var storageRef = storageMod.ref(storage, 'users/avatars/' + user.uid + '/avatar_' + Date.now());
            var snapshot = await storageMod.uploadBytes(storageRef, file);
            var url = await storageMod.getDownloadURL(snapshot.ref);

            await firestoreMod.setDoc(
                firestoreMod.doc(db, 'users', user.uid),
                { avatarUrl: url, updatedAt: firestoreMod.serverTimestamp() },
                { merge: true }
            );

            if (DASH.profile) DASH.profile.avatarUrl = url;
            if (img) {
                img.src = url;
                img.style.opacity = '1';
            }
            window.alert(window.danahT('dash2.avatarUploaded', 'Profile photo updated.'));
        } catch (error) {
            console.error('[Dashboard] avatar upload failed:', error);
            if (img) img.style.opacity = '1';
            window.alert(window.danahT('dash2.avatarFailed', 'Failed to upload your photo. Please try a smaller image.'));
        }
    }
})();
