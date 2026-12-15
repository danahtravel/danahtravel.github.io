/* ============================================================
   DANAH TRAVEL — FLIGHT SEARCH
   Path: ./src/assets/js/flights-search-page.js
   ------------------------------------------------------------------
   Calls the Cloud Run API:
     GET /api/flights/search?origin&destination&departureDate
                             &returnDate&adults&travelClass
   which proxies Amadeus v2 shopping. No fare is ever taken from
   our own database — the GDS is the only source of price.

   Booking is a REQUEST: the live offer is written to
   `reservation_requests` (public create is permitted by rules) and a
   consultant tickets it. We never send the traveller to a payment
   page for a fare the server cannot re-price.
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

    var formEl = $('flight-form');
    var msgEl = $('flights-msg');
    var resultsEl = $('flights-results');
    var listEl = $('flights-list');
    var emptyEl = $('flights-empty');
    var countEl = $('flights-count');

    var modal = $('book-flight-modal');
    var modalSummary = $('book-flight-summary');
    var modalMsg = $('book-flight-msg');

    var lastQuery = null;
    var offers = [];
    var selected = null;

    function showMsg(el, text, kind) {
        if (!el) return;
        el.textContent = text;
        el.className = (el === modalMsg ? 'form-msg mt-3 ' : 'form-msg mt-3 ') + (kind === 'ok' ? 'ok' : 'bad');
        el.style.display = 'block';
    }
    function hideMsg(el) { if (el) el.style.display = 'none'; }

    /* ---------- Formatting ---------- */
    // ISO-8601 duration (PT2H30M) → "2h 30m"
    function formatDuration(iso) {
        if (!iso) return '—';
        var m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(String(iso));
        if (!m) return String(iso);
        var d = parseInt(m[1] || '0', 10);
        var h = parseInt(m[2] || '0', 10);
        var min = parseInt(m[3] || '0', 10);
        var parts = [];
        if (d) parts.push(d + T('flights.unit.d', 'd'));
        if (h) parts.push(h + T('flights.unit.h', 'h'));
        if (min) parts.push(min + T('flights.unit.m', 'm'));
        return parts.length ? parts.join(' ') : '—';
    }

    function formatTime(iso) {
        if (!iso) return '—';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso).slice(11, 16) || '—';
        try {
            return d.toLocaleTimeString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                hour: '2-digit', minute: '2-digit'
            });
        } catch (_) { return d.toTimeString().slice(0, 5); }
    }

    function formatDate(iso) {
        if (!iso) return '—';
        var d = new Date(iso);
        if (isNaN(d.getTime())) return String(iso).slice(0, 10);
        try {
            return d.toLocaleDateString(activeLang() === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', {
                day: '2-digit', month: 'short'
            });
        } catch (_) { return d.toDateString(); }
    }

    function money(amount, currency) {
        var code = currency || T('checkout.currency', 'SAR');
        var num = parseFloat(amount);
        if (isNaN(num)) return '—';
        return code + ' ' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    /* ---------- Offer normalisation ---------- */
    function legsOf(offer) {
        return (offer && Array.isArray(offer.itineraries)) ? offer.itineraries : [];
    }

    function legMeta(leg) {
        var segs = (leg && Array.isArray(leg.segments)) ? leg.segments : [];
        if (!segs.length) return null;
        var first = segs[0];
        var last = segs[segs.length - 1];
        return {
            from: (first.departure && first.departure.iataCode) || '—',
            to: (last.arrival && last.arrival.iataCode) || '—',
            departAt: first.departure && first.departure.at,
            arriveAt: last.arrival && last.arrival.at,
            carrier: first.carrierCode || '',
            number: (first.carrierCode || '') + (first.number || ''),
            stops: Math.max(0, segs.length - 1)
        };
    }

    function carrierName(code, dict) {
        if (!code) return '—';
        var entry = dict && dict[code];
        return entry || code;
    }

    /* ---------- Rendering ---------- */
    function legHtml(meta, label) {
        if (!meta) return '';
        var stopText = meta.stops === 0
            ? T('flights.nonstop', 'Non-stop')
            : (meta.stops + ' ' + (meta.stops === 1 ? T('flights.stop', 'stop') : T('flights.stops', 'stops')));
        return '' +
            '<div class="d-flex align-items-center gap-2 mb-1">' +
              '<span class="flight-chip"><i class="fas fa-plane" aria-hidden="true"></i> ' + esc(label) + '</span>' +
              '<span class="flight-stops">' + esc(stopText) + '</span>' +
            '</div>' +
            '<div class="d-flex align-items-center">' +
              '<div class="text-center">' +
                '<div class="flight-time">' + esc(formatTime(meta.departAt)) + '</div>' +
                '<div class="flight-iata">' + esc(meta.from) + '</div>' +
              '</div>' +
              '<div class="flight-line"></div>' +
              '<div class="text-center">' +
                '<div class="flight-time">' + esc(formatTime(meta.arriveAt)) + '</div>' +
                '<div class="flight-iata">' + esc(meta.to) + '</div>' +
              '</div>' +
            '</div>' +
            '<div style="font-size:.72rem;color:var(--text-muted);margin-top:4px;">' +
              esc(formatDate(meta.departAt)) +
            '</div>';
    }

    function renderOffers(list, dict) {
        offers = list;

        if (!list.length) {
            if (resultsEl) resultsEl.style.display = 'none';
            if (emptyEl) emptyEl.style.display = 'block';
            return;
        }
        if (emptyEl) emptyEl.style.display = 'none';
        if (resultsEl) resultsEl.style.display = 'block';
        if (countEl) {
            countEl.textContent = list.length + ' ' + T('flights.found', 'options found');
        }

        listEl.innerHTML = list.map(function (offer, index) {
            var legs = legsOf(offer);
            var outbound = legMeta(legs[0]);
            var inbound = legs[1] ? legMeta(legs[1]) : null;
            var price = offer.price || {};
            var airline = carrierName(outbound && outbound.carrier, dict);
            var totalDuration = formatDuration(legs[0] && legs[0].duration);

            return '' +
                '<article class="flight-card">' +
                  '<div class="row g-3 align-items-center">' +
                    '<div class="col-lg-6 col-md-7">' +
                      '<div class="d-flex align-items-center gap-2 mb-2">' +
                        '<i class="fas fa-plane-up" style="color:var(--blue);" aria-hidden="true"></i>' +
                        '<strong style="color:var(--text-h);font-size:.92rem;">' + esc(airline) + '</strong>' +
                        (outbound && outbound.number
                            ? '<span class="flight-iata">' + esc(outbound.number) + '</span>' : '') +
                        '<span class="flight-stops">· ' + esc(totalDuration) + '</span>' +
                      '</div>' +
                      legHtml(outbound, T('flights.outbound', 'Outbound')) +
                      (inbound ? '<div class="mt-3">' + legHtml(inbound, T('flights.inbound', 'Return')) + '</div>' : '') +
                    '</div>' +
                    '<div class="col-lg-3 col-md-5 text-md-end">' +
                      '<div style="font-size:.68rem;font-weight:800;text-transform:uppercase;letter-spacing:.6px;color:var(--text-muted);">' +
                        esc(T('flights.totalPrice', 'Total fare')) +
                      '</div>' +
                      '<div class="flight-price">' + esc(money(price.grandTotal, price.currency)) + '</div>' +
                      '<div style="font-size:.7rem;color:var(--text-muted);">' +
                        esc(T('flights.perPax', 'for all passengers')) +
                      '</div>' +
                    '</div>' +
                    '<div class="col-lg-3 col-md-12 text-lg-end">' +
                      '<button type="button" class="btn-blue w-100 book-flight-btn" data-index="' + index + '" style="justify-content:center;">' +
                        '<i class="fas fa-ticket me-2" aria-hidden="true"></i>' +
                        '<span data-i18n="flights.bookBtn">Book flight</span>' +
                      '</button>' +
                    '</div>' +
                  '</div>' +
                '</article>';
        }).join('');

        if (typeof window.applyTranslations === 'function') window.applyTranslations(activeLang());
    }

    /* ---------- Search ---------- */
    async function search(event) {
        if (event) event.preventDefault();
        hideMsg(msgEl);

        var origin = ($('fl-from') ? $('fl-from').value : '').trim().toUpperCase();
        var destination = ($('fl-to') ? $('fl-to').value : '').trim().toUpperCase();
        var depart = $('fl-depart') ? $('fl-depart').value : '';
        var ret = $('fl-return') ? $('fl-return').value : '';
        var adults = $('fl-pax') ? $('fl-pax').value : '1';
        var cabin = $('fl-cabin') ? $('fl-cabin').value : 'ECONOMY';

        if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination)) {
            showMsg(msgEl, T('flights.err.iata', 'Enter both airports as 3-letter IATA codes (e.g. RUH, DXB).'), 'bad');
            return;
        }
        if (origin === destination) {
            showMsg(msgEl, T('flights.err.sameCity', 'Origin and destination must be different airports.'), 'bad');
            return;
        }
        if (!depart) {
            showMsg(msgEl, T('flights.err.date', 'Please choose a departure date.'), 'bad');
            return;
        }
        if (ret && ret < depart) {
            showMsg(msgEl, T('flights.err.returnBefore', 'The return date cannot be before the departure date.'), 'bad');
            return;
        }

        var btn = $('fl-submit');
        var label = btn ? btn.querySelector('span') : null;
        var original = label ? label.textContent : '';
        if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
        if (label) label.textContent = T('flights.searching', 'Searching…');
        if (resultsEl) resultsEl.style.display = 'none';
        if (emptyEl) emptyEl.style.display = 'none';

        lastQuery = {
            origin: origin, destination: destination, depart: depart,
            ret: ret, adults: adults, cabin: cabin
        };

        var url = API_BASE + '/api/flights/search'
            + '?origin=' + encodeURIComponent(origin)
            + '&destination=' + encodeURIComponent(destination)
            + '&departureDate=' + encodeURIComponent(depart)
            + '&adults=' + encodeURIComponent(adults)
            + '&travelClass=' + encodeURIComponent(cabin)
            + (ret ? '&returnDate=' + encodeURIComponent(ret) : '');

        try {
            var response = await fetch(url, { headers: { 'Accept': 'application/json' } });
            var payload = await response.json().catch(function () { return {}; });

            if (!response.ok) {
                var apiError = payload && (payload.error || payload.message);
                showMsg(msgEl, apiError
                    ? T('flights.err.api', 'The fare service could not complete this search: ') + apiError
                    : T('flights.err.apiGeneric', 'The fare service did not respond as expected. Please try again.'), 'bad');
                if (emptyEl) emptyEl.style.display = 'block';
                return;
            }

            var list = Array.isArray(payload && payload.data) ? payload.data : [];
            var dict = (payload && payload.dictionaries && payload.dictionaries.carriers) || {};
            renderOffers(list, dict);
        } catch (error) {
            console.error('[Flights] search failed:', error);
            var offline = (error instanceof TypeError);
            showMsg(msgEl, offline
                ? T('flights.err.network', 'We could not reach the fare service. Check your connection and try again.')
                : T('flights.err.generic', 'Something went wrong while searching. Please try again.'), 'bad');
            if (emptyEl) emptyEl.style.display = 'block';
        } finally {
            if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
            if (label) label.textContent = original || T('flights.search', 'Search flights');
        }
    }

    /* ---------- Book modal ---------- */
    function openModal(index) {
        var offer = offers[index];
        if (!offer) return;
        selected = offer;

        var legs = legsOf(offer);
        var outbound = legMeta(legs[0]);
        var inbound = legs[1] ? legMeta(legs[1]) : null;
        var price = offer.price || {};

        if (modalSummary) {
            modalSummary.innerHTML = '' +
                '<div class="d-flex justify-content-between gap-3 mb-1">' +
                  '<span style="color:var(--text-muted);">' + esc(T('flights.outbound', 'Outbound')) + '</span>' +
                  '<strong style="color:var(--text-h);">' +
                    esc(outbound ? outbound.from + ' → ' + outbound.to : '—') +
                    ' · ' + esc(outbound ? formatDate(outbound.departAt) : '—') +
                  '</strong>' +
                '</div>' +
                (inbound
                    ? '<div class="d-flex justify-content-between gap-3 mb-1">' +
                        '<span style="color:var(--text-muted);">' + esc(T('flights.inbound', 'Return')) + '</span>' +
                        '<strong style="color:var(--text-h);">' + esc(inbound.from + ' → ' + inbound.to) + '</strong>' +
                      '</div>'
                    : '') +
                '<div class="d-flex justify-content-between gap-3">' +
                  '<span style="color:var(--text-muted);">' + esc(T('flights.totalPrice', 'Total fare')) + '</span>' +
                  '<strong style="color:var(--blue);">' + esc(money(price.grandTotal, price.currency)) + '</strong>' +
                '</div>';
        }

        hideMsg(modalMsg);
        if (modal) { modal.style.display = 'block'; }
    }

    function closeModal() {
        if (modal) modal.style.display = 'none';
        selected = null;
    }

    async function submitBooking(event) {
        event.preventDefault();
        if (!selected || !lastQuery) return;
        hideMsg(modalMsg);

        var name = $('bf-name') ? $('bf-name').value.trim() : '';
        var phone = $('bf-phone') ? $('bf-phone').value.trim() : '';
        var email = $('bf-email') ? $('bf-email').value.trim() : '';
        var notes = $('bf-notes') ? $('bf-notes').value.trim() : '';

        if (name.length < 2) {
            showMsg(modalMsg, T('auth.err.nameRequired', 'Please enter your full name.'), 'bad');
            return;
        }
        if (!/^\+?[0-9\s\-()]{7,20}$/.test(phone)) {
            showMsg(modalMsg, T('auth.err.invalidPhone', 'Please enter a valid phone number.'), 'bad');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showMsg(modalMsg, T('auth.err.invalidEmail', 'Please enter a valid email address.'), 'bad');
            return;
        }

        var btn = $('book-flight-submit');
        if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }

        try {
            var db = (window.DanahFirebase && window.DanahFirebase.db) || null;
            if (!db) throw new Error('services_unavailable');

            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var user = (window.DanahFirebase && window.DanahFirebase.auth && window.DanahFirebase.auth.currentUser) || null;

            var legs = legsOf(selected);
            var outbound = legMeta(legs[0]);
            var inbound = legs[1] ? legMeta(legs[1]) : null;

            await mod.addDoc(mod.collection(db, 'reservation_requests'), {
                uid: user ? user.uid : null,
                type: 'flight',
                status: 'new',
                fullName: name,
                phone: phone,
                email: email,
                notes: notes,
                destination: outbound ? outbound.to : lastQuery.destination,
                travelDate: lastQuery.depart,
                returnDate: lastQuery.ret || null,
                travellers: String(lastQuery.adults),
                packageType: 'Flight Only',
                cabinClass: lastQuery.cabin,
                offer: {
                    origin: outbound ? outbound.from : lastQuery.origin,
                    destination: outbound ? outbound.to : lastQuery.destination,
                    carrier: outbound ? outbound.number : '',
                    outboundAt: outbound ? outbound.departAt : null,
                    inboundAt: inbound ? inbound.departAt : null,
                    grandTotal: (selected.price && selected.price.grandTotal) || null,
                    currency: (selected.price && selected.price.currency) || 'SAR',
                    offerId: selected.id || null
                },
                source: 'flights_page',
                createdAt: mod.serverTimestamp()
            });

            showMsg(modalMsg, T('flights.modal.success',
                'Request received. A Danah consultant will confirm the fare and ticket it with you.'), 'ok');
            setTimeout(function () {
                closeModal();
                if (event.target) event.target.reset();
            }, 1400);
        } catch (error) {
            console.error('[Flights] booking request failed:', error);
            var denied = error && error.code === 'permission-denied';
            showMsg(modalMsg, denied
                ? T('flights.modal.denied', 'Your account cannot submit this request. Please contact support.')
                : T('flights.modal.error', 'We could not send the request. Please try again or call our office.'), 'bad');
        } finally {
            if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
        }
    }

    /* ---------- Wiring ---------- */
    if (formEl) formEl.addEventListener('submit', search);

    if (listEl) {
        listEl.addEventListener('click', function (event) {
            var btn = event.target.closest('.book-flight-btn');
            if (btn) openModal(parseInt(btn.dataset.index, 10));
        });
    }

    ['book-flight-close', 'book-flight-cancel'].forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener('click', closeModal);
    });
    if (modal) {
        modal.addEventListener('click', function (event) {
            if (event.target === modal) closeModal();
        });
    }
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && modal && modal.style.display === 'block') closeModal();
    });

    var bookForm = $('book-flight-form');
    if (bookForm) bookForm.addEventListener('submit', submitBooking);

    // Keep IATA inputs uppercase and constrained.
    ['fl-from', 'fl-to'].forEach(function (id) {
        var el = $(id);
        if (!el) return;
        el.addEventListener('input', function () {
            el.value = el.value.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 3);
        });
    });

    // Default the departure date to tomorrow and floor it at today.
    var departEl = $('fl-depart');
    if (departEl) {
        var today = new Date();
        var iso = function (d) { return d.toISOString().slice(0, 10); };
        departEl.min = iso(today);
        if (!departEl.value) {
            var tmr = new Date(today.getTime() + 86400000);
            departEl.value = iso(tmr);
        }
    }

    // Re-render results on language switch so times/durations localise.
    window.addEventListener('danah-lang-change', function () {
        if (offers.length) search(null);
    });
})();
