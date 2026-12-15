/* ============================================================
   DANAH TRAVEL — PRODUCTION CHECKOUT CLIENT (SNB ePay READY)
   Path: ./src/assets/js/checkout-client.js
   ------------------------------------------------------------------
   Reads:  ?cartId=<docId> | ?packageId=<docId>
           &collection=products   (optional, defaults to "products")
           &qty=1..10             (optional, defaults to 1)

   Single active gateway (SNB ePay Clause 8-12):
     GET  /api/payments/config  → { activeGateway, currency, supportedMethods }
     POST /api/payments/snb-session  (snb_mpgs — SNB MPGS Hosted Checkout)
     POST /api/payments/moyasar-charge (moyasar_psp — SNB via Moyasar PSP)

   Zero-trust: the browser NEVER submits an amount. The backend prices
   the item from Firestore. Raw card numbers/CVV never touch this page
   (PCI DSS SAQ-A) — payment happens on the gateway's hosted page.
   ============================================================ */
(function () {
    'use strict';

    var API_BASE = 'https://api-xoc3s3equa-uc.a.run.app';
    var MAX_QTY = 10;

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

    /* ---------- DOM ---------- */
    var $ = function (id) { return document.getElementById(id); };
    var msgEl = $('checkout-msg');
    var payBtn = $('pay-btn');
    var payLabel = $('pay-btn-label');
    var qtySelect = $('passenger-qty');
    var summaryPackage = $('summary-package');
    var summaryUnit = $('summary-unit');
    var summaryTotal = $('summary-total');
    var ackCheck = $('checkout-ack-check');
    var ackLabel = $('checkout-ack-label');

    function showMsg(text, kind) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = 'form-msg mt-3 ' + (kind === 'ok' ? 'ok' : 'bad');
        msgEl.style.display = 'block';
    }
    function hideMsg() {
        if (msgEl) msgEl.style.display = 'none';
    }

    /* ---------- URL parameters (validated) ---------- */
    var params = new URLSearchParams(window.location.search);
    var rawCartId = (params.get('cartId') || params.get('packageId') || '').trim();
    var rawCollection = (params.get('collection') || 'products').trim();

    var cartId = /^[A-Za-z0-9_.\-]{1,128}$/.test(rawCartId) ? rawCartId : '';
    var collection = /^[A-Za-z0-9_]{1,60}$/.test(rawCollection) ? rawCollection : 'products';

    var quantity = parseInt(params.get('qty') || '1', 10);
    if (isNaN(quantity) || quantity < 1) quantity = 1;
    if (quantity > MAX_QTY) quantity = MAX_QTY;

    /* ---------- Local state ---------- */
    var product = null;      // { title, titleAr, meta, image, unit }
    var unitPrice = null;    // number | null
    var itemMissing = false;
    var isBusyState = false;
    var activeGateway = 'moyasar_psp'; // safe default; replaced by /api/payments/config
    var gatewayConfigReady = false;
    var gatewayConfigFailed = false;
    var configMaintenanceShown = false;

    /* ---------- Helpers ---------- */
    function money(value) {
        if (typeof value !== 'number' || !isFinite(value)) return '—';
        return T('checkout.currency', 'SAR') + ' ' +
            value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function displayTitle() {
        if (!product) return '—';
        return activeLang() === 'ar'
            ? (product.titleAr || product.title || '—')
            : (product.title || product.titleAr || '—');
    }

    function displayMeta() {
        if (!product) return '—';
        return product.meta || T('checkout.itemFallback', 'Selected travel package');
    }

    function renderSummary() {
        if (summaryPackage) summaryPackage.textContent = displayTitle();
        if (summaryUnit) summaryUnit.textContent = money(unitPrice);
        if (summaryTotal) {
            summaryTotal.textContent = (unitPrice === null) ? '—' : money(unitPrice * quantity);
        }
    }

    /* ---------- Passenger select ---------- */
    if (qtySelect) {
        qtySelect.value = String(quantity);
        qtySelect.addEventListener('change', function () {
            var next = parseInt(qtySelect.value, 10);
            quantity = (isNaN(next) || next < 1) ? 1 : Math.min(next, MAX_QTY);
            qtySelect.value = String(quantity);
            renderSummary();
        });
    }

    /* ---------- Single active gateway UI (from /api/payments/config) ---------- */
    function renderGatewayUI() {
        var card = $('gateway-active-card');
        var nameEl = $('gateway-active-name');
        var descEl = $('gateway-active-desc');
        var iconEl = $('gateway-active-icon');

        if (gatewayConfigFailed) {
            if (card) {
                card.setAttribute('data-gateway', 'unavailable');
                card.classList.add('is-unavailable');
            }
            if (nameEl) {
                nameEl.setAttribute('data-i18n', 'checkout.gateway.maintenanceTitle');
                nameEl.textContent = T('checkout.gateway.maintenanceTitle', 'Online payment temporarily unavailable');
            }
            if (descEl) {
                descEl.setAttribute('data-i18n', 'checkout.gateway.maintenanceDesc');
                descEl.textContent = T('checkout.gateway.maintenanceDesc', 'The payment gateway is under maintenance. Please try again shortly or contact support.');
            }
            if (iconEl) iconEl.className = 'fas fa-triangle-exclamation';
            return;
        }

        if (card) card.classList.remove('is-unavailable');
        var isSnb = activeGateway === 'snb_mpgs';

        if (card) card.setAttribute('data-gateway', activeGateway);
        if (nameEl) {
            nameEl.setAttribute('data-i18n', isSnb ? 'checkout.gateway.snb' : 'checkout.gateway.activeMoyasar');
            nameEl.textContent = T(
                isSnb ? 'checkout.gateway.snb' : 'checkout.gateway.activeMoyasar',
                isSnb ? 'SNB ePay — Saudi National Bank' : 'Moyasar — SNB ePay PSP'
            );
        }
        if (descEl) {
            descEl.setAttribute('data-i18n', isSnb ? 'checkout.gateway.snbDesc' : 'checkout.gateway.activeMoyasarDesc');
            descEl.textContent = T(
                isSnb ? 'checkout.gateway.snbDesc' : 'checkout.gateway.activeMoyasarDesc',
                isSnb
                    ? 'mada · Visa · Mastercard · 3-D Secure 2 · SAR'
                    : 'mada · Visa · Mastercard · 3-D Secure 2 · SAR'
            );
        }
        if (iconEl) {
            iconEl.className = isSnb ? 'fas fa-building-columns' : 'fas fa-shield-halved';
        }
    }

    function canPayNow() {
        return !!cartId && !itemMissing && gatewayConfigReady && !gatewayConfigFailed && !!(ackCheck && ackCheck.checked);
    }

    function updatePayButton() {
        if (!payBtn) return;
        payBtn.disabled = isBusyState || !canPayNow();
    }

    async function loadGatewayConfig() {
        try {
            var response = await fetch(API_BASE + '/api/payments/config', {
                method: 'GET',
                headers: { 'Accept': 'application/json' },
                cache: 'no-store'
            });
            if (!response.ok) {
                throw new Error('config_http_' + response.status);
            }
            var cfg = await response.json().catch(function () { return {}; });
            if (!cfg || (cfg.activeGateway !== 'snb_mpgs' && cfg.activeGateway !== 'moyasar_psp')) {
                throw new Error('config_invalid');
            }
            activeGateway = cfg.activeGateway;
            gatewayConfigReady = true;
            gatewayConfigFailed = false;
            if (configMaintenanceShown) {
                configMaintenanceShown = false;
                hideMsg();
            }
        } catch (err) {
            gatewayConfigReady = false;
            gatewayConfigFailed = true;
            configMaintenanceShown = true;
            console.warn('[Checkout] Payment gateway config unavailable:', err && err.message);
            showMsg(T('checkout.err.maintenance', 'Online payment is temporarily unavailable due to gateway maintenance. Please try again shortly or contact support.'), 'bad');
        }
        renderGatewayUI();
        updatePayButton();
    }

    /* ---------- Pre-payment acknowledgment (Clauses 2-7 & 6-1) ---------- */
    if (ackCheck) {
        ackCheck.checked = false;
        ackCheck.addEventListener('change', function () {
            if (ackLabel) ackLabel.classList.toggle('is-invalid', !ackCheck.checked && !!msgEl && msgEl.style.display !== 'none' && msgEl.classList.contains('bad'));
            if (ackCheck.checked && ackLabel) ackLabel.classList.remove('is-invalid');
            updatePayButton();
        });
    }

    /* ---------- Missing package reference ---------- */
    if (!cartId) {
        var missing = $('checkout-missing');
        var body = $('checkout-body');
        if (missing) missing.style.display = 'flex';
        if (body) body.style.display = 'none';
        var trust = $('checkout-trust');
        if (trust) trust.style.display = 'none';
        return; // nothing else to initialise
    }

    if (payBtn) {
        payBtn.disabled = true;
        payBtn.addEventListener('click', startPayment);
    }

    renderGatewayUI();
    updatePayButton();
    loadGatewayConfig();

    /* ---------- Load the package for display ---------- */
    (async function loadPackage() {
        var loading = $('package-loading');
        var card = $('package-card');
        var fallback = $('package-fallback');

        function settle(ok) {
            if (loading) loading.style.display = 'none';
            if (ok && card) card.style.display = 'block';
            if (!ok && fallback) fallback.style.display = 'block';
        }

        function hydrateCard() {
            var titleEl = $('package-title');
            var metaEl = $('package-meta');
            var imgEl = $('package-image');
            if (titleEl) titleEl.textContent = displayTitle();
            if (metaEl) metaEl.textContent = displayMeta();
            if (imgEl && product && product.image) {
                imgEl.src = product.image;
                imgEl.alt = displayTitle();
                imgEl.onerror = function () {
                    imgEl.src = '/media/images/logos/logo.svg';
                };
            }
            renderSummary();
        }

        try {
            var bridge = await waitForBridge(6000);
            if (!bridge || !bridge.db) throw new Error('firestore_unavailable');

            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var snap = await mod.getDoc(mod.doc(bridge.db, collection, cartId));

            if (!snap.exists()) {
                itemMissing = true;
                settle(false);
                renderSummary();
                showMsg(T('checkout.notFound', 'This package is no longer available. Please choose another package.'), 'bad');
                updatePayButton();
                return;
            }

            var data = snap.data();
            var rawUnit = (data.pricing && data.pricing.total_SAR) || data.price_SAR || null;
            unitPrice = (rawUnit === null || isNaN(parseFloat(rawUnit))) ? null : parseFloat(rawUnit);

            var metaParts = [];
            if (data.duration) metaParts.push(String(data.duration));
            if (data.destination) metaParts.push(String(data.destination));
            if (data.location && data.location.country) metaParts.push(String(data.location.country));

            product = {
                title: data.title || '',
                titleAr: data.titleAr || data.title_ar || '',
                meta: metaParts.join(' • '),
                image: data.image || (data.media && data.media.thumbnail) || data.image_url || '',
                unit: unitPrice
            };

            hydrateCard();
            settle(true);
            updatePayButton();
        } catch (error) {
            // Firestore rules / offline: still allow payment, backend re-prices.
            console.warn('[Checkout] Package preview unavailable:', error && error.message);
            settle(false);
            renderSummary();
            updatePayButton();
        }
    })();

    /* ---------- Firebase bridge readiness ---------- */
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

    /* ---------- Auth (single-shot state read) ---------- */
    async function currentUser() {
        var bridge = await waitForBridge(6000);
        var authModule = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
        var auth = (bridge && bridge.auth) ? bridge.auth : authModule.getAuth();

        if (auth.currentUser) return auth.currentUser;

        return new Promise(function (resolve) {
            var settled = false;
            var timer = setTimeout(function () {
                if (settled) return;
                settled = true;
                try { unsubscribe(); } catch (_) {}
                resolve(auth.currentUser || null);
            }, 8000);

            var unsubscribe = authModule.onAuthStateChanged(auth, function (user) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                unsubscribe();
                resolve(user || null);
            });
        });
    }

    /* ---------- Payment ---------- */
    function setBusy(isBusy) {
        isBusyState = isBusy;
        updatePayButton();
        if (payLabel) {
            payLabel.setAttribute('data-i18n', isBusy ? 'checkout.processing' : 'checkout.payBtn');
            payLabel.textContent = isBusy
                ? T('checkout.processing', 'Opening secure payment page…')
                : T('checkout.payBtn', 'Continue to secure payment');
        }
    }

    function loadCheckoutScriptOnce(src) {
        return new Promise(function (resolve, reject) {
            var existing = document.querySelector('script[data-mpgs-checkout]');
            if (existing) {
                if (window.Checkout) return resolve();
                existing.addEventListener('load', function () { resolve(); }, { once: true });
                existing.addEventListener('error', function () { reject(new Error('mpgs_script_load_failed')); }, { once: true });
                return;
            }
            var script = document.createElement('script');
            script.src = src;
            script.async = true;
            script.setAttribute('data-mpgs-checkout', '1');
            script.addEventListener('load', function () { resolve(); }, { once: true });
            script.addEventListener('error', function () { reject(new Error('mpgs_script_load_failed')); }, { once: true });
            document.head.appendChild(script);
        });
    }

    async function startPayment() {
        hideMsg();

        if (!gatewayConfigReady || gatewayConfigFailed) {
            showMsg(T('checkout.err.maintenance', 'Online payment is temporarily unavailable due to gateway maintenance. Please try again shortly or contact support.'), 'bad');
            return;
        }

        if (ackCheck && !ackCheck.checked) {
            if (ackLabel) ackLabel.classList.add('is-invalid');
            showMsg(T('checkout.ack.required', 'Please confirm that you have read and agree to the Payment Policy and Refund Policy before paying.'), 'bad');
            if (ackCheck.focus) ackCheck.focus();
            return;
        }

        setBusy(true);

        try {
            var user = await currentUser();
            if (!user) {
                var back = window.location.pathname + window.location.search;
                window.location.href = '/login/?redirect=' + encodeURIComponent(back);
                return;
            }

            var idToken = await user.getIdToken();
            var lang = activeLang();
            var origin = window.location.origin;
            var successUrl = origin + '/payment_status/';
            var backUrl = origin + '/payment_status/?cancelled=1';

            var payload = {
                cartId: cartId,
                collection: collection,
                quantity: quantity,
                lang: lang,
                successUrl: successUrl,
                backUrl: backUrl,
                customer: {
                    name: user.displayName || user.name || '',
                    email: user.email || '',
                    phone: user.phoneNumber || ''
                }
            };

            if (activeGateway === 'snb_mpgs') {
                var snbResponse = await fetch(API_BASE + '/api/payments/snb-session', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + idToken
                    },
                    body: JSON.stringify(payload)
                });
                var snbData = await snbResponse.json().catch(function () { return {}; });

                if (!snbResponse.ok || !snbData.success) {
                    throw new Error(snbData.error || T('checkout.err.gateway', 'The payment gateway could not be initialised. Please try again.'));
                }

                try {
                    sessionStorage.setItem('danah-payment-ref', snbData.orderId || '');
                    sessionStorage.setItem('danah-payment-gateway', 'snb_mpgs');
                } catch (_) {}

                if (snbData.paymentUrl) {
                    window.location.href = snbData.paymentUrl;
                    return;
                }

                if (!snbData.sessionId) {
                    throw new Error(T('checkout.err.noUrl', 'The gateway did not return a checkout session. Please try again.'));
                }

                var scriptUrl = snbData.checkoutJsUrl || 'https://ap-gateway.mastercard.com/checkout/version/73/checkout.js';
                await loadCheckoutScriptOnce(scriptUrl);

                if (!window.Checkout || typeof window.Checkout.configure !== 'function' || typeof window.Checkout.showPaymentPage !== 'function') {
                    throw new Error(T('checkout.err.mpgsScript', 'The SNB ePay hosted checkout could not be loaded. Please try again.'));
                }

                // Hosted Checkout: raw card data is entered only inside MPGS's hosted page (SAQ-A).
                window.Checkout.configure({ session: { id: snbData.sessionId } });
                window.Checkout.showPaymentPage();
                return;
            }

            // Default: SNB ePay via Moyasar PSP (single active gateway)
            var response = await fetch(API_BASE + '/api/payments/moyasar-charge', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': 'Bearer ' + idToken
                },
                body: JSON.stringify(payload)
            });

            var data = await response.json().catch(function () { return {}; });
            if (!response.ok || !data.success) {
                throw new Error(data.error || T('checkout.err.gateway', 'The payment gateway could not be initialised. Please try again.'));
            }
            if (!data.paymentUrl) {
                throw new Error(T('checkout.err.noUrl', 'The gateway did not return a checkout link. Please try again.'));
            }

            try {
                sessionStorage.setItem('danah-payment-ref', data.orderId || data.invoiceId || '');
                sessionStorage.setItem('danah-payment-gateway', 'moyasar_psp');
            } catch (_) {}

            window.location.href = data.paymentUrl;
        } catch (error) {
            setBusy(false);
            var message = (error && error.message) ? error.message : '';
            var isNetwork = (error instanceof TypeError) || /Failed to fetch|NetworkError/i.test(message);
            showMsg(isNetwork
                ? T('checkout.err.network', 'Network error. Please check your connection and try again.')
                : (message || T('checkout.err.generic', 'Something went wrong. Please try again.')), 'bad');
        }
    }

    /* ---------- Re-render on language switch ---------- */
    window.addEventListener('danah-lang-change', function () {
        if (product) {
            var titleEl = $('package-title');
            var metaEl = $('package-meta');
            if (titleEl) titleEl.textContent = displayTitle();
            if (metaEl) metaEl.textContent = displayMeta();
        }
        renderGatewayUI();
        renderSummary();
        if (configMaintenanceShown) {
            showMsg(T('checkout.err.maintenance', 'Online payment is temporarily unavailable due to gateway maintenance. Please try again shortly or contact support.'), 'bad');
        }
        if (!payLabel || isBusyState) return;
        payLabel.setAttribute('data-i18n', 'checkout.payBtn');
        payLabel.textContent = T('checkout.payBtn', 'Continue to secure payment');
    });
})();
