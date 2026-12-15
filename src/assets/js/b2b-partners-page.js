/* ============================================================
   DANAH TRAVEL — B2B PARTNERS
   Path: ./src/assets/js/b2b-partners-page.js
   ------------------------------------------------------------------
   Corporate & sub-agent onboarding application. Writes to Firestore
   `support_tickets` with category: 'b2b_onboarding' so the request is
   reviewed in /admin/b2b_agents_admin/.
   Firestore rules require the applicant to be signed in and to own
   the ticket (uid == request.auth.uid), so the form is gated by auth.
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

    var notice = $('b2b-auth-notice');
    var formWrap = $('b2b-form-wrap');
    var userEmailEl = $('b2b-user-email');
    var form = $('b2b-form');
    var msgEl = $('b2b-msg');
    var submitBtn = $('b2b-submit');
    var submitLabel = $('b2b-submit-label');

    var state = { user: null, authReady: false };

    /* ---------- Message / busy helpers ---------- */
    function showMsg(text, kind) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = 'form-msg mt-3 ' + (kind === 'ok' ? 'ok' : 'bad');
        msgEl.style.display = 'block';
    }
    function hideMsg() {
        if (msgEl) msgEl.style.display = 'none';
    }
    function setBusy(busy) {
        if (submitBtn) {
            submitBtn.disabled = busy;
            submitBtn.setAttribute('aria-busy', busy ? 'true' : 'false');
        }
        if (submitLabel) {
            submitLabel.setAttribute('data-i18n', busy ? 'b2b.form.processing' : 'b2b.form.submit');
            submitLabel.textContent = busy
                ? T('b2b.form.processing', 'Submitting your application…')
                : T('b2b.form.submit', 'Submit partnership application');
        }
    }

    /* ---------- Auth gate ---------- */
    function applyAuthState(user) {
        state.user = user || null;
        state.authReady = true;

        if (user) {
            if (notice) notice.style.display = 'none';
            if (formWrap) formWrap.style.display = '';
            if (userEmailEl) userEmailEl.textContent = user.email || '';

            var contact = $('b2b-contact');
            var email = $('b2b-email');
            if (contact && !contact.value && user.displayName) contact.value = user.displayName;
            if (email && !email.value && user.email) email.value = user.email;
        } else {
            if (notice) notice.style.display = 'flex';
            if (formWrap) formWrap.style.display = 'none';
            if (userEmailEl) userEmailEl.textContent = '';
        }
    }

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

    async function initAuth() {
        var bridge = await waitForBridge(10000);
        if (!bridge || !bridge.auth) {
            applyAuthState(null);
            return;
        }

        applyAuthState(bridge.auth.currentUser || null);

        try {
            var authMod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
            authMod.onAuthStateChanged(bridge.auth, function (user) {
                applyAuthState(user);
            });
        } catch (err) {
            console.warn('[B2B] auth listener unavailable:', err && err.message);
        }
    }

    /* ---------- Submit ---------- */
    async function submitApplication(event) {
        if (event) event.preventDefault();
        hideMsg();

        if (!state.user) {
            showMsg(T('b2b.form.err.auth', 'Please sign in to submit your application.'), 'bad');
            if (notice) notice.style.display = 'flex';
            return;
        }

        var agency = ($('b2b-agency') ? $('b2b-agency').value : '').trim();
        var partnerType = $('b2b-type') ? $('b2b-type').value : 'sub-agent';
        var contact = ($('b2b-contact') ? $('b2b-contact').value : '').trim();
        var email = ($('b2b-email') ? $('b2b-email').value : '').trim();
        var phone = ($('b2b-phone') ? $('b2b-phone').value : '').trim();
        var city = ($('b2b-city') ? $('b2b-city').value : '').trim();
        var crNumber = ($('b2b-cr') ? $('b2b-cr').value : '').trim();
        var volumeRaw = ($('b2b-volume') ? $('b2b-volume').value : '').trim();
        var monthlyVolume = Number(volumeRaw) || 0;
        var notes = ($('b2b-message') ? $('b2b-message').value : '').trim();

        if (!agency || !contact || !email || !phone || !notes) {
            showMsg(T('b2b.form.err.required', 'Please complete all required fields.'), 'bad');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showMsg(T('b2b.form.err.email', 'Please enter a valid business email address.'), 'bad');
            return;
        }

        var typeLabel = partnerType === 'corporate'
            ? T('b2b.form.typeCorporate', 'Corporate travel account')
            : T('b2b.form.typeSubAgent', 'Sub-agent / travel agency');

        var bodyText = [
            'Agency / company: ' + agency,
            'Partnership type: ' + typeLabel,
            'Contact person: ' + contact,
            'Business email: ' + email,
            'Phone: ' + phone,
            'City: ' + (city || '—'),
            'Commercial registration: ' + (crNumber || '—'),
            'Estimated monthly volume (SAR): ' + (monthlyVolume ? String(monthlyVolume) : '—'),
            '',
            notes
        ].join('\n');

        setBusy(true);
        try {
            var bridge = await waitForBridge(8000);
            if (!bridge || !bridge.db) throw new Error('services_unavailable');
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');

            await mod.addDoc(mod.collection(bridge.db, 'support_tickets'), {
                uid: state.user.uid,
                userEmail: state.user.email || email,
                requesterName: contact,
                requesterEmail: email,
                name: agency,
                agencyName: agency,
                partnerType: partnerType,
                contactName: contact,
                email: email,
                phone: phone,
                city: city || null,
                crNumber: crNumber || null,
                monthlyVolume: monthlyVolume,
                category: 'b2b_onboarding',
                subject: 'b2b_onboarding',
                priority: 'high',
                status: 'open',
                message: bodyText,
                notes: notes,
                messages: [{
                    author: contact || email,
                    body: bodyText,
                    at: new Date().toISOString()
                }],
                source: 'b2b_partners_page',
                createdAt: mod.serverTimestamp()
            });

            showMsg(T('b2b.form.success', 'Your partnership application has been received. Our team will review it and contact you within two business days.'), 'ok');
            if (form) form.reset();
            if (state.user && state.user.email) {
                var emailField = $('b2b-email');
                if (emailField) emailField.value = state.user.email;
            }
        } catch (error) {
            console.error('[B2B] application failed:', error);
            var code = error && error.code;
            var message;
            if (error && error.message === 'services_unavailable') {
                message = T('b2b.form.err.services', 'The partner portal is temporarily unavailable. Please try again shortly.');
            } else if (code === 'permission-denied') {
                message = T('b2b.form.err.denied', 'Your account cannot submit this application right now. Please contact support.');
            } else {
                message = T('b2b.form.err.generic', 'Something went wrong. Please try again.');
            }
            showMsg(message, 'bad');
        } finally {
            setBusy(false);
        }
    }

    if (form) form.addEventListener('submit', submitApplication);

    /* ---------- Boot ---------- */
    initAuth();

    window.addEventListener('danah-lang-change', function () {
        if (submitBtn && !submitBtn.disabled && submitLabel) {
            submitLabel.textContent = T('b2b.form.submit', 'Submit partnership application');
        }
    });
})();
