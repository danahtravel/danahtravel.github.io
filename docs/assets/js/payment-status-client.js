/* ============================================================
   DANAH TRAVEL — PAYMENT STATUS CLIENT
   Path: ./src/assets/js/payment-status-client.js
   ------------------------------------------------------------------
   Handles the hosted-gateway return URLs:
       SNB ePay   /payment_status/?gateway=snb_mpgs&orderId=<orderId>&resultIndicator=<indicator>
       Moyasar    /payment_status/?id=<invoiceId>&status=<status>
       Either     /payment_status/?cancelled=1
   When the visitor is signed in, SNB ePay returns are verified
   server-side via POST /api/payments/snb-verify (RETRIEVE_ORDER), and
   the Firestore `payments/{ref}` ledger record is authoritative.
   ============================================================ */
(function () {
    'use strict';

    var API_BASE = 'https://api-xoc3s3equa-uc.a.run.app';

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
        var attr = document.documentElement.getAttribute('lang');
        return attr === 'ar' ? 'ar' : 'en';
    }

    var $ = function (id) { return document.getElementById(id); };

    /* ---------- URL parameters ---------- */
    var params = new URLSearchParams(window.location.search);
    var PAYMENT_REF = /^[A-Za-z0-9_.\-]{1,128}$/;

    var rawOrderId = (params.get('orderId') || params.get('orderid') || '').trim();
    var orderId = PAYMENT_REF.test(rawOrderId) ? rawOrderId : '';
    var resultIndicator = (params.get('resultIndicator') || '').trim();

    var rawId = (orderId || params.get('id') || params.get('invoice_id') || params.get('ref') || '').trim();
    var invoiceId = PAYMENT_REF.test(rawId) ? rawId : '';

    if (!invoiceId) {
        try {
            var storedRef = (sessionStorage.getItem('danah-payment-ref') || '').trim();
            if (PAYMENT_REF.test(storedRef)) invoiceId = storedRef;
        } catch (_) {}
    }

    var rawStatus = (params.get('status') || '').trim();
    var cancelledFlag = /^(1|true|yes)/i.test((params.get('cancelled') || '').trim());

    /* ---------- Status vocabulary ---------- */
    function mapGateway(value) {
        var s = String(value || '').trim().toLowerCase();
        if (!s) return '';
        if (['paid', 'captured', 'purchased', 'authorized', 'approved', 'success', 'succeeded', 'completed'].indexOf(s) !== -1) return 'paid';
        if (['pending', 'initiated', 'processing', 'in_progress', 'on_hold', 'created'].indexOf(s) !== -1) return 'pending';
        if (['failed', 'declined', 'voided', 'error', 'rejected'].indexOf(s) !== -1) return 'failed';
        if (['canceled', 'cancelled', 'expired', 'abandoned'].indexOf(s) !== -1) return 'cancelled';
        return '';
    }

    var VIEW = {
        paid: {
            icon: 'fa-circle-check',
            color: '#10b981',
            tint: 'rgba(16,185,129,.12)',
            title: ['status.paid.title', 'Payment received'],
            desc: ['status.paid.desc', 'Your payment was captured successfully. Your invoice and booking confirmation are on their way to your inbox.'],
            primary: { href: '/my_bookings/', icon: 'fa-calendar-check', label: ['status.btn.bookings', 'My Bookings'] },
            secondary: { href: '/packages_pricing/', icon: 'fa-plane-departure', label: ['status.btn.explore', 'Explore packages'] }
        },
        pending: {
            icon: 'fa-hourglass-half',
            color: '#f59e0b',
            tint: 'rgba(245,158,11,.12)',
            title: ['status.pending.title', 'Pending verification'],
            desc: ['status.pending.desc', 'We have your payment reference and are waiting for the gateway to confirm it. This usually takes a few minutes — you do not need to pay again.'],
            primary: { href: '/my_bookings/', icon: 'fa-calendar-check', label: ['status.btn.bookings', 'My Bookings'] },
            secondary: { href: '/contact/', icon: 'fa-headset', label: ['status.btn.support', 'Contact support'] }
        },
        cancelled: {
            icon: 'fa-ban',
            color: '#64748b',
            tint: 'rgba(100,116,139,.12)',
            title: ['status.cancelled.title', 'Payment cancelled'],
            desc: ['status.cancelled.desc', 'No money was taken. You can return to checkout whenever you are ready to complete the booking.'],
            primary: { href: '/checkout/', icon: 'fa-rotate-right', label: ['status.btn.retry', 'Try again'] },
            secondary: { href: '/my_bookings/', icon: 'fa-calendar-check', label: ['status.btn.bookings', 'My Bookings'] }
        },
        failed: {
            icon: 'fa-circle-xmark',
            color: '#ef4444',
            tint: 'rgba(239,68,68,.12)',
            title: ['status.failed.title', 'Payment failed'],
            desc: ['status.failed.desc', 'The gateway did not complete this payment. No booking was created — you can retry with the same or a different card.'],
            primary: { href: '/checkout/', icon: 'fa-rotate-right', label: ['status.btn.retry', 'Try again'] },
            secondary: { href: '/contact/', icon: 'fa-headset', label: ['status.btn.support', 'Contact support'] }
        },
        unknown: {
            icon: 'fa-circle-question',
            color: '#3b82f6',
            tint: 'rgba(59,130,246,.12)',
            title: ['status.unknown.title', 'Nothing to show yet'],
            desc: ['status.unknown.desc', 'We could not find a payment reference in this link. If you completed a payment, check My Bookings or contact our team with your receipt.'],
            primary: { href: '/packages_pricing/', icon: 'fa-box-open', label: ['status.btn.packages', 'Browse packages'] },
            secondary: { href: '/contact/', icon: 'fa-headset', label: ['status.btn.support', 'Contact support'] }
        }
    };

    /* ---------- Ledger record ---------- */
    var record = {
        gatewayStatus: rawStatus || '',
        amount: null,
        currency: '',
        createdAt: null,
        cartId: '',
        collection: ''
    };
    var signedIn = false;
    var loadFailed = false;
    var cartCleared = false;

    function initialView() {
        if (cancelledFlag) return 'cancelled';
        var mapped = mapGateway(rawStatus);
        if (mapped) return mapped;
        return invoiceId ? 'pending' : 'unknown';
    }

    var currentView = initialView();

    /* ---------- Cart reconciliation (verified payments ONLY) ---------- */
    function reconcileCartAfterPayment(isVerifiedPaid, isLedgerPaid) {
        if (cartCleared) return;
        if (!(isVerifiedPaid || isLedgerPaid) || currentView !== 'paid') return;
        cartCleared = true;
        try {
            if (window.DanahCart) {
                if (
                    record.cartId &&
                    typeof window.DanahCart.removeByCartId === 'function' &&
                    typeof window.DanahCart.getItems === 'function'
                ) {
                    var existing = window.DanahCart.getItems();
                    var hasOther = existing.some(function (it) {
                        return it.cartId !== record.cartId && it.id !== record.cartId;
                    });
                    if (hasOther) {
                        window.DanahCart.removeByCartId(record.cartId, { silent: true });
                        return;
                    }
                }
                if (typeof window.DanahCart.clear === 'function') {
                    window.DanahCart.clear({ silent: true });
                    return;
                }
            }
            localStorage.removeItem('danah_cart_v1');
        } catch (_) {}
    }

    /* ---------- Rendering ---------- */
    function currencyText() {
        return record.currency || T('checkout.currency', 'SAR');
    }

    function amountText() {
        if (typeof record.amount !== 'number' || !isFinite(record.amount)) return '\u2014';
        return currencyText() + ' ' +
            record.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function dateText() {
        var value = record.createdAt;
        if (!value) return '\u2014';
        var date = null;
        try {
            if (typeof value.toDate === 'function') date = value.toDate();
            else if (typeof value === 'number') date = new Date(value);
            else if (typeof value === 'string') date = new Date(value);
        } catch (_) {}
        if (!date || isNaN(date.getTime())) return '\u2014';
        try {
            return date.toLocaleString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
            });
        } catch (_) {
            return date.toLocaleString();
        }
    }

    function retryTarget() {
        if (record.cartId) {
            var q = '?cartId=' + encodeURIComponent(record.cartId);
            if (record.collection) q += '&collection=' + encodeURIComponent(record.collection);
            return '/checkout/' + q;
        }
        return '/packages_pricing/';
    }

    function setAction(anchor, iconEl, labelEl, cfg) {
        if (!anchor) return;
        anchor.setAttribute('href', cfg.href);
        if (iconEl) iconEl.className = 'fas ' + cfg.icon + ' me-2';
        if (labelEl) {
            labelEl.setAttribute('data-i18n', cfg.label[0]);
            labelEl.textContent = T(cfg.label[0], cfg.label[1]);
        }
    }

    function render() {
        var cfg = VIEW[currentView] || VIEW.unknown;
        var icon = $('status-icon');
        var titleEl = $('status-title');
        var descEl = $('status-desc');
        var loading = $('status-loading');
        var card = $('status-card');
        var details = $('status-details');
        var note = $('status-note');

        if (loading) loading.style.display = 'none';
        if (card) card.style.display = 'block';

        if (icon) {
            icon.style.background = cfg.tint;
            icon.style.color = cfg.color;
            icon.innerHTML = '<i class="fas ' + cfg.icon + '" aria-hidden="true"></i>';
        }
        if (titleEl) titleEl.textContent = T(cfg.title[0], cfg.title[1]);
        if (descEl) descEl.textContent = T(cfg.desc[0], cfg.desc[1]);

        if (details) details.style.display = invoiceId ? 'block' : 'none';
        if ($('status-ref')) $('status-ref').textContent = invoiceId || '\u2014';
        if ($('status-amount')) $('status-amount').textContent = amountText();
        if ($('status-date')) $('status-date').textContent = dateText();
        if ($('status-gateway')) {
            $('status-gateway').textContent = record.gatewayStatus
                ? String(record.gatewayStatus).toUpperCase()
                : '\u2014';
        }

        if (note) {
            if (invoiceId && !signedIn) {
                note.innerHTML = T('status.notSignedIn', 'Sign in to see the full receipt details for this payment.') +
                    ' <a href="/login/?redirect=' + encodeURIComponent(window.location.pathname + window.location.search) + '" class="fw-semibold" style="color: var(--blue);">' +
                    T('status.signIn', 'Sign in') + '</a>';
                note.style.display = 'block';
            } else if (loadFailed) {
                note.textContent = T('status.loadError', 'We could not read your payment record just now. The gateway status below is still shown.');
                note.style.display = 'block';
            } else {
                note.style.display = 'none';
            }
        }

        var primary = Object.assign({}, cfg.primary);
        var secondary = Object.assign({}, cfg.secondary);

        if (currentView === 'cancelled' || currentView === 'failed') {
            primary.href = retryTarget();
            if (!record.cartId) {
                primary.icon = 'fa-box-open';
                primary.label = ['status.btn.packages', 'Browse packages'];
            }
        }

        setAction($('status-primary'), $('status-primary-icon'), $('status-primary-label'), primary);
        setAction($('status-secondary'), $('status-secondary-icon'), $('status-secondary-label'), secondary);
    }

    /* ---------- Firebase ---------- */
    function waitForBridge(timeoutMs) {
        return new Promise(function (resolve) {
            var startedAt = Date.now();
            (function poll() {
                if (window.DanahFirebase && window.DanahFirebase.auth) return resolve(window.DanahFirebase);
                if (Date.now() - startedAt > timeoutMs) return resolve(null);
                setTimeout(poll, 80);
            })();
        });
    }

    async function currentUserOnce(timeoutMs) {
        var bridge = await waitForBridge(timeoutMs || 6000);
        if (!bridge || !bridge.auth) return null;
        var auth = bridge.auth;
        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');

        return new Promise(function (resolve) {
            var settled = false;
            var unsubscribe = function () {};
            var timer = setTimeout(function () {
                if (settled) return;
                settled = true;
                try { unsubscribe(); } catch (_) {}
                resolve(auth.currentUser || null);
            }, timeoutMs || 6000);

            unsubscribe = mod.onAuthStateChanged(auth, function (user) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                try { unsubscribe(); } catch (_) {}
                resolve(user || null);
            });
        });
    }

    async function enrichFromLedger() {
        if (!invoiceId) return;

        var verifiedPaid = false;
        var ledgerConfirmedPaid = false;

        try {
            var user = null;
            try {
                user = await currentUserOnce(8000);
            } catch (_) {}
            signedIn = !!user;

            if (orderId && !cancelledFlag && (user || resultIndicator)) {
                try {
                    var verifyHeaders = { 'Content-Type': 'application/json' };
                    if (user) {
                        var idToken = await user.getIdToken();
                        verifyHeaders['Authorization'] = 'Bearer ' + idToken;
                    }
                    var verifyResp = await fetch(API_BASE + '/api/payments/snb-verify', {
                        method: 'POST',
                        headers: verifyHeaders,
                        body: JSON.stringify({
                            orderId: orderId,
                            resultIndicator: resultIndicator,
                            lang: activeLang()
                        })
                    });
                    var verifyData = await verifyResp.json().catch(function () { return {}; });
                    if (verifyResp.ok && verifyData.success) {
                        verifiedPaid = true;
                        invoiceId = verifyData.orderId || orderId;
                        record.gatewayStatus = verifyData.status || 'CAPTURED';
                        if (typeof verifyData.amount === 'number') record.amount = verifyData.amount;
                        record.currency = verifyData.currency || 'SAR';
                        record.bookingRef = verifyData.bookingRef || '';
                        if (!record.cartId && verifyData.cartId) record.cartId = verifyData.cartId;
                        currentView = 'paid';
                        try { sessionStorage.removeItem('danah-payment-ref'); } catch (_) {}
                    } else if (verifyData && verifyData.code === 'SNB_3DS_UNVERIFIED') {
                        console.warn('[PaymentStatus] SNB ePay 3DS verification pending');
                    }
                } catch (verifyError) {
                    console.warn('[PaymentStatus] SNB verify failed:', verifyError && verifyError.message);
                }
            }

            if (!user || !user.uid) return;

            try {
                var bridge = await waitForBridge(6000);
                if (!bridge || !bridge.db) return;
                var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
                var snap = await mod.getDoc(mod.doc(bridge.db, 'payments', invoiceId));

                if (!snap.exists()) {
                    var refFields = ['orderId', 'gatewayRef', 'reference', 'ngeniusOrderReference', 'merchantOrderReference'];
                    for (var fi = 0; fi < refFields.length && !snap.exists(); fi++) {
                        var field = refFields[fi];
                        try {
                            var refQuery = mod.query(
                                mod.collection(bridge.db, 'payments'),
                                mod.where('uid', '==', user.uid),
                                mod.where(field, '==', invoiceId),
                                mod.limit(1)
                            );
                            var refSnap = await mod.getDocs(refQuery);
                            if (!refSnap.empty) {
                                snap = refSnap.docs[0];
                                break;
                            }
                        } catch (probeError) {
                            console.warn('[PaymentStatus] Fallback lookup on ' + field + ' failed:', probeError && probeError.message);
                        }
                    }

                    if (!snap.exists()) {
                        try {
                            var ownQuery = mod.query(
                                mod.collection(bridge.db, 'payments'),
                                mod.where('uid', '==', user.uid)
                            );
                            var ownSnap = await mod.getDocs(ownQuery);
                            ownSnap.forEach(function (ownDoc) {
                                if (snap.exists()) return;
                                var p = ownDoc.data() || {};
                                if (p.orderId === invoiceId ||
                                    p.gatewayRef === invoiceId ||
                                    p.reference === invoiceId ||
                                    p.ngeniusOrderReference === invoiceId ||
                                    p.merchantOrderReference === invoiceId) {
                                    snap = ownDoc;
                                }
                            });
                        } catch (ownError) {
                            console.warn('[PaymentStatus] Owner ledger scan failed:', ownError && ownError.message);
                        }
                    }
                }

                if (!snap.exists()) return;

                if (snap.id && snap.id !== invoiceId) invoiceId = snap.id;

                try { sessionStorage.removeItem('danah-payment-ref'); } catch (_) {}

                var data = snap.data() || {};
                record.gatewayStatus = data.status || record.gatewayStatus;
                record.amount = (typeof data.amount === 'number') ? data.amount : null;
                record.currency = data.currency || 'SAR';
                record.createdAt = data.createdAt || null;
                record.cartId = data.cartId || record.cartId || '';
                record.collection = data.sourceCollection || '';

                var stored = mapGateway(data.status);
                if (stored === 'paid') ledgerConfirmedPaid = true;

                if (stored) {
                    currentView = (verifiedPaid && stored === 'pending')
                        ? 'paid'
                        : ((cancelledFlag && stored === 'pending') ? 'cancelled' : stored);
                } else if (verifiedPaid) {
                    currentView = 'paid';
                }
            } catch (error) {
                console.warn('[PaymentStatus] Ledger lookup failed:', error && error.message);
                loadFailed = true;
            }
        } finally {
            reconcileCartAfterPayment(verifiedPaid, ledgerConfirmedPaid);
        }
    }

    /* ---------- Boot ---------- */
    render();

    enrichFromLedger().then(function () {
        render();
    }).catch(function () {
        render();
    });

    window.addEventListener('danah-lang-change', function () {
        render();
    });
})();