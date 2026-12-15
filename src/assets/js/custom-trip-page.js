/* ============================================================
   DANAH TRAVEL — CUSTOM TRIP BUILDER
   Path: ./src/assets/js/custom-trip-page.js
   ------------------------------------------------------------------
   Bespoke VIP / honeymoon / multi-leg itinerary request builder.
   Writes directly to Firestore `custom_quotes` with status: 'new'
   (public create allowed by rules) so requests appear inside
   /admin/itinerary_builder_admin/.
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

    var form = $('custom-trip-form');
    var legsWrap = $('ctrip-legs');
    var addLegBtn = $('ctrip-add-leg');
    var msgEl = $('ctrip-msg');
    var submitBtn = $('ctrip-submit');
    var submitLabel = $('ctrip-submit-label');
    var styleInputs = Array.prototype.slice.call(document.querySelectorAll('input[name="trip-style"]'));

    /* ---------- Travel style selector ---------- */
    function selectedStyle() {
        for (var i = 0; i < styleInputs.length; i++) {
            if (styleInputs[i].checked) return styleInputs[i].value;
        }
        return 'Bespoke';
    }
    function paintStyles() {
        styleInputs.forEach(function (input) {
            var label = input.closest ? input.closest('.ctrip-style') : null;
            if (label) label.classList.toggle('is-selected', input.checked);
        });
    }
    styleInputs.forEach(function (input) {
        input.addEventListener('change', paintStyles);
    });
    paintStyles();

    /* ---------- Leg rows ---------- */
    function legLabels(row) {
        if (!row) return;
        row.querySelectorAll('[data-leg-label]').forEach(function (el) {
            var key = el.getAttribute('data-leg-label');
            el.textContent = T('customtrip.leg.' + key, el.textContent);
        });
        row.querySelectorAll('[data-leg-ph]').forEach(function (el) {
            var key = el.getAttribute('data-leg-ph');
            el.setAttribute('placeholder', T('customtrip.leg.' + key, el.getAttribute('placeholder') || ''));
        });
        var removeBtn = row.querySelector('.ctrip-remove');
        if (removeBtn) {
            var label = T('customtrip.leg.remove', 'Remove leg');
            removeBtn.setAttribute('title', label);
            removeBtn.setAttribute('aria-label', label);
        }
    }

    function refreshLegControls() {
        if (!legsWrap) return;
        var rows = Array.prototype.slice.call(legsWrap.querySelectorAll('.ctrip-leg'));
        rows.forEach(function (row) {
            legLabels(row);
            var btn = row.querySelector('.ctrip-remove');
            if (btn) btn.style.display = rows.length > 1 ? '' : 'none';
        });
    }

    function addLegRow(leg) {
        if (!legsWrap) return;
        leg = leg || {};
        var row = document.createElement('div');
        row.className = 'ctrip-leg';
        row.innerHTML = '' +
            '<div class="row g-2 align-items-end">' +
              '<div class="col-md-2 col-6">' +
                '<label class="form-label" data-leg-label="from"></label>' +
                '<input type="text" class="form-control form-control-sm leg-from" maxlength="8" autocomplete="off" data-leg-ph="fromPh" value="' + esc(leg.from || '') + '">' +
              '</div>' +
              '<div class="col-md-2 col-6">' +
                '<label class="form-label" data-leg-label="to"></label>' +
                '<input type="text" class="form-control form-control-sm leg-to" maxlength="8" autocomplete="off" data-leg-ph="toPh" value="' + esc(leg.to || '') + '">' +
              '</div>' +
              '<div class="col-md-3 col-6">' +
                '<label class="form-label" data-leg-label="date"></label>' +
                '<input type="date" class="form-control form-control-sm leg-date" value="' + esc(leg.date || '') + '">' +
              '</div>' +
              '<div class="col-md-2 col-6">' +
                '<label class="form-label" data-leg-label="carrier"></label>' +
                '<input type="text" class="form-control form-control-sm leg-carrier" maxlength="30" data-leg-ph="carrierPh" value="' + esc(leg.carrier || '') + '">' +
              '</div>' +
              '<div class="col-md-2 col-6">' +
                '<label class="form-label" data-leg-label="fare"></label>' +
                '<input type="number" min="0" step="0.01" class="form-control form-control-sm leg-fare" data-leg-ph="farePh" value="' + (leg.fare ? esc(leg.fare) : '') + '">' +
              '</div>' +
              '<div class="col-md-1 col-12 text-end">' +
                '<button type="button" class="btn-outline ctrip-remove" style="padding: 6px 10px;"><i class="fas fa-xmark" aria-hidden="true"></i></button>' +
              '</div>' +
            '</div>';
        legsWrap.appendChild(row);
        refreshLegControls();
    }

    function readLegs() {
        if (!legsWrap) return [];
        return Array.prototype.slice.call(legsWrap.querySelectorAll('.ctrip-leg')).map(function (row) {
            return {
                from: (row.querySelector('.leg-from') ? row.querySelector('.leg-from').value : '').trim().toUpperCase(),
                to: (row.querySelector('.leg-to') ? row.querySelector('.leg-to').value : '').trim().toUpperCase(),
                carrier: (row.querySelector('.leg-carrier') ? row.querySelector('.leg-carrier').value : '').trim(),
                date: (row.querySelector('.leg-date') ? row.querySelector('.leg-date').value : '') || '',
                fare: Number(row.querySelector('.leg-fare') ? row.querySelector('.leg-fare').value : 0) || 0
            };
        }).filter(function (leg) {
            return leg.from || leg.to || leg.carrier || leg.date || leg.fare > 0;
        });
    }

    if (addLegBtn) {
        addLegBtn.addEventListener('click', function () {
            addLegRow({});
            var rows = legsWrap ? legsWrap.querySelectorAll('.ctrip-leg') : [];
            var last = rows.length ? rows[rows.length - 1] : null;
            var input = last ? last.querySelector('.leg-from') : null;
            if (input) input.focus();
        });
    }

    if (legsWrap) {
        legsWrap.addEventListener('click', function (event) {
            var btn = event.target.closest ? event.target.closest('.ctrip-remove') : null;
            if (!btn) return;
            var row = btn.closest('.ctrip-leg');
            if (!row) return;
            if (legsWrap.querySelectorAll('.ctrip-leg').length <= 1) return;
            row.remove();
            refreshLegControls();
        });
    }

    // Start with one empty leg row.
    addLegRow({});

    /* ---------- Message / busy state ---------- */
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
            submitLabel.setAttribute('data-i18n', busy ? 'customtrip.form.processing' : 'customtrip.form.submit');
            submitLabel.textContent = busy
                ? T('customtrip.form.processing', 'Sending your request…')
                : T('customtrip.form.submit', 'Request my bespoke quote');
        }
    }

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

    function collectServices() {
        return Array.prototype.slice.call(document.querySelectorAll('input[name="trip-service"]:checked'))
            .map(function (input) { return input.value; });
    }

    /* ---------- Submit ---------- */
    async function submitTrip(event) {
        if (event) event.preventDefault();
        hideMsg();

        var fullName = ($('ctrip-name') ? $('ctrip-name').value : '').trim();
        var email = ($('ctrip-email') ? $('ctrip-email').value : '').trim();
        var phone = ($('ctrip-phone') ? $('ctrip-phone').value : '').trim();
        var pax = Math.max(1, parseInt($('ctrip-pax') ? $('ctrip-pax').value : '1', 10) || 1);
        var cabin = $('ctrip-cabin') ? $('ctrip-cabin').value : 'Economy';
        var startDate = ($('ctrip-start') ? $('ctrip-start').value : '') || '';
        var nights = parseInt($('ctrip-nights') ? $('ctrip-nights').value : '', 10) || null;
        var budget = parseFloat($('ctrip-budget') ? $('ctrip-budget').value : '') || null;
        var notes = ($('ctrip-notes') ? $('ctrip-notes').value : '').trim();
        var style = selectedStyle();

        var legs = readLegs().filter(function (leg) { return leg.from && leg.to; });
        if (!fullName || !email || !phone || !legs.length) {
            showMsg(T('customtrip.form.err.required', 'Please enter your name, email, phone and at least one route leg.'), 'bad');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showMsg(T('customtrip.form.err.email', 'Please enter a valid email address.'), 'bad');
            return;
        }

        var services = collectServices();
        var farePerPax = legs.reduce(function (sum, leg) { return sum + (Number(leg.fare) || 0); }, 0);
        var estimatedTotal = Math.round(farePerPax * pax * 100) / 100;

        setBusy(true);
        try {
            var bridge = await waitForBridge(8000);
            if (!bridge || !bridge.db) throw new Error('services_unavailable');
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var user = (bridge.auth && bridge.auth.currentUser) ? bridge.auth.currentUser : null;

            await mod.addDoc(mod.collection(bridge.db, 'custom_quotes'), {
                clientName: fullName,
                clientEmail: email,
                clientPhone: phone,
                fullName: fullName,
                email: email,
                phone: phone,
                tier: style,
                pax: pax,
                cabin: cabin,
                travelDate: startDate || (legs[0] ? legs[0].date : '') || null,
                nights: nights,
                budgetPerPerson: budget,
                legs: legs,
                services: services.join(', '),
                serviceList: services,
                markupPct: 0,
                subtotal: estimatedTotal,
                markup: 0,
                vat: 0,
                total: estimatedTotal,
                currency: 'SAR',
                notes: notes,
                status: 'new',
                source: 'custom_trip_page',
                uid: user ? user.uid : null,
                createdAt: mod.serverTimestamp()
            });

            showMsg(T('customtrip.form.success', 'Your custom trip request has been received. A Danah travel designer will contact you within 24 hours.'), 'ok');
            if (form) form.reset();
            if (legsWrap) legsWrap.innerHTML = '';
            addLegRow({});
            paintStyles();
        } catch (error) {
            console.error('[CustomTrip] submission failed:', error);
            var code = error && error.code;
            var message;
            if (error && error.message === 'services_unavailable') {
                message = T('customtrip.form.err.services', 'The custom trip desk is temporarily unavailable. Please try again shortly.');
            } else if (code === 'permission-denied') {
                message = T('customtrip.form.err.denied', 'Your request could not be submitted. Please contact support.');
            } else {
                message = T('customtrip.form.err.generic', 'Something went wrong. Please try again.');
            }
            showMsg(message, 'bad');
        } finally {
            setBusy(false);
        }
    }

    if (form) form.addEventListener('submit', submitTrip);

    /* ---------- Language switch ---------- */
    window.addEventListener('danah-lang-change', function () {
        refreshLegControls();
        if (submitBtn && !submitBtn.disabled && submitLabel) {
            submitLabel.textContent = T('customtrip.form.submit', 'Request my bespoke quote');
        }
    });
})();
