/* ============================================================
   DANAH TRAVEL — MANAGE MY BOOKING (public)
   Path: ./src/assets/js/booking-lookup-client.js
   ------------------------------------------------------------------
   Posts { reference, contact } to /api/bookings/lookup. The endpoint
   runs with the Admin SDK (anonymous Firestore reads are denied by
   rules) and only answers when BOTH the reference and the contact
   details match the booking.
   ============================================================ */
(function () {
    'use strict';

    var API_BASE = 'https://api-xoc3s3equa-uc.a.run.app';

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

    var formEl = $('lookup-form');
    var msgEl = $('lookup-msg');
    var resultEl = $('lookup-result');
    var submitBtn = $('lookup-submit');

    var lastBooking = null;

    function showMsg(text, kind) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.className = 'form-msg mb-3 ' + (kind === 'ok' ? 'ok' : 'bad');
        msgEl.style.display = 'block';
    }
    function hideMsg() { if (msgEl) msgEl.style.display = 'none'; }

    function fmtDate(iso) {
        if (!iso) return '—';
        var date = new Date(iso);
        if (isNaN(date.getTime())) return '—';
        try {
            return date.toLocaleDateString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                day: '2-digit', month: 'short', year: 'numeric'
            });
        } catch (_) { return date.toLocaleDateString(); }
    }

    function money(amount, currency) {
        if (typeof amount !== 'number' || !isFinite(amount)) return '—';
        var code = currency || T('checkout.currency', 'SAR');
        return code + ' ' + amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function statusPill(status) {
        var raw = String(status || '').toUpperCase();
        var tone = 'info';
        var key = 'lookup.status.confirmed';
        var fallback = 'Confirmed';

        if (raw === 'CANCELLED' || raw === 'CANCELED' || raw === 'VOIDED') {
            tone = 'danger'; key = 'lookup.status.cancelled'; fallback = 'Cancelled';
        } else if (raw === 'COMPLETED' || raw === 'PAST' || raw === 'FULFILLED') {
            tone = 'gray'; key = 'lookup.status.completed'; fallback = 'Completed';
        } else if (raw === 'PENDING' || raw === 'PROCESSING' || raw === 'PENDING_REVIEW' || raw === 'REQUESTED') {
            tone = 'warn'; key = 'lookup.status.pending'; fallback = 'Processing';
        } else if (raw === 'CONFIRMED' || raw === 'CAPTURED' || raw === 'PAID') {
            tone = 'good'; key = 'lookup.status.confirmed'; fallback = 'Confirmed';
        }

        return '<span class="status-pill ' + tone + '">' + esc(T(key, fallback)) + '</span>';
    }

    function renderBooking(booking) {
        lastBooking = booking;

        if ($('lookup-result-ref')) $('lookup-result-ref').textContent = booking.reference || '—';
        if ($('lookup-result-status')) $('lookup-result-status').outerHTML = statusPill(booking.status)
            .replace('<span ', '<span id="lookup-result-status" ');
        if ($('lookup-result-title')) $('lookup-result-title').textContent = booking.title || 'Danah booking';
        if ($('lookup-result-traveler')) {
            $('lookup-result-traveler').textContent = booking.travelerName || T('lookup.notProvided', 'On file');
        }
        if ($('lookup-result-route')) {
            var route = [];
            if (booking.airline) route.push(booking.airline);
            if (booking.destination) route.push(booking.destination);
            $('lookup-result-route').textContent = route.length
                ? route.join(' · ')
                : T('lookup.notProvided', 'On file');
        }
        if ($('lookup-result-date')) $('lookup-result-date').textContent = fmtDate(booking.travelDate || booking.createdAt);
        if ($('lookup-result-amount')) $('lookup-result-amount').textContent = money(booking.amount, booking.currency);

        if (resultEl) {
            resultEl.style.display = 'block';
            try { resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) {}
        }
    }

    async function lookup(event) {
        event.preventDefault();
        hideMsg();
        if (resultEl) resultEl.style.display = 'none';

        var reference = $('lookup-ref') ? $('lookup-ref').value.trim() : '';
        var contact = $('lookup-contact') ? $('lookup-contact').value.trim() : '';

        if (reference.length < 4) {
            showMsg(T('lookup.err.ref', 'Please enter the booking reference from your confirmation email.'), 'bad');
            return;
        }
        if (!contact) {
            showMsg(T('lookup.err.contact', 'Please enter the email address or mobile number used for the booking.'), 'bad');
            return;
        }

        if (submitBtn) { submitBtn.disabled = true; submitBtn.setAttribute('aria-busy', 'true'); }
        var label = submitBtn ? submitBtn.querySelector('span') : null;
        var original = label ? label.textContent : '';
        if (label) label.textContent = T('lookup.searching', 'Searching…');

        try {
            var response = await fetch(API_BASE + '/api/bookings/lookup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reference: reference, contact: contact })
            });

            var data = await response.json().catch(function () { return {}; });

            if (response.status === 429) {
                showMsg(T('lookup.err.tooMany', 'Too many attempts. Please wait a few minutes and try again.'), 'bad');
                return;
            }
            if (!response.ok || !data.success || !data.booking) {
                showMsg(
                    T('lookup.err.notFound', 'No booking matched that reference and contact details. Please check and try again.'),
                    'bad'
                );
                return;
            }

            renderBooking(data.booking);
        } catch (error) {
            console.error('[Lookup] failed:', error);
            showMsg(
                T('lookup.err.network', 'We could not reach our booking service. Please check your connection and try again.'),
                'bad'
            );
        } finally {
            if (submitBtn) { submitBtn.disabled = false; submitBtn.removeAttribute('aria-busy'); }
            if (label) label.textContent = original || T('lookup.submit', 'Find my booking');
        }
    }

    if (formEl) formEl.addEventListener('submit', lookup);

    window.addEventListener('danah-lang-change', function () {
        // Re-render the visible result in the new language.
        if (lastBooking && resultEl && resultEl.style.display === 'block') {
            renderBooking(lastBooking);
        }
    });
})();
