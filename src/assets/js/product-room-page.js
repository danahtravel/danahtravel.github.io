/* ============================================================
   DANAH TRAVEL — PRODUCT ROOM & PACKAGE EXPLORER
   Path: ./src/assets/js/product-room-page.js
   ------------------------------------------------------------
   Public live catalog explorer reading directly from the
   Firestore `products`, `inventory`, and `airlines` collections.
   Uses dynamic CDN imports and window.DanahFirebase.db so it
   loads safely as a classic deferred page script.
   ============================================================ */
(function () {
  'use strict';

  if (window.__danahProductRoomInit) return;
  window.__danahProductRoomInit = true;

  var FALLBACK_AIRLINES = {
    SV: { nameEn: 'Saudia', nameAr: 'الخطوط السعودية', logo: '/media/images/logos/airlines/Logo_of_Saudia.svg' },
    RX: { nameEn: 'Riyadh Air', nameAr: 'طيران الرياض', logo: '/media/images/logos/airlines/Riyadh_Air_Logo.svg' },
    XY: { nameEn: 'Flynas', nameAr: 'طيران ناس', logo: '/media/images/logos/airlines/Flynas_Logo.svg' },
    F3: { nameEn: 'Flyadeal', nameAr: 'فلاي أديل', logo: '/media/images/logos/airlines/Flyadeal_Logo.svg' },
    EK: { nameEn: 'Emirates', nameAr: 'طيران الإمارات', logo: '/media/images/logos/airlines/Emirates_Logo.svg' },
    EY: { nameEn: 'Etihad Airways', nameAr: 'الاتحاد للطيران', logo: '/media/images/logos/airlines/Etihad-airways-logo.svg' },
    GF: { nameEn: 'Gulf Air', nameAr: 'طيران الخليج', logo: '/media/images/logos/airlines/Gulf_Air_Logo_2018.svg' },
    G9: { nameEn: 'Air Arabia', nameAr: 'العربية للطيران', logo: '/media/images/logos/airlines/Air_Arabia_Logo.svg' },
    FZ: { nameEn: 'flydubai', nameAr: 'فلاي دبي', logo: '/media/images/logos/airlines/Fly_Dubai_logo_2010_03.svg' },
    GA: { nameEn: 'Garuda Indonesia', nameAr: 'غارودا إندونيسيا', logo: '/media/images/logos/airlines/Garuda_Indonesia_Logo.svg' },
    AK: { nameEn: 'AirAsia', nameAr: 'إير آسيا', logo: '/media/images/logos/airlines/AirAsia_New_Logo.svg' },
    '6E': { nameEn: 'IndiGo', nameAr: 'إنديجو', logo: '/media/images/logos/airlines/IndiGo.svg' },
    PR: { nameEn: 'Philippine Airlines', nameAr: 'الخطوط الجوية الفلبينية', logo: '/media/images/logos/airlines/Philippine_Airlines_logo.svg' },
    CA: { nameEn: 'Air China', nameAr: 'الخطوط الجوية الصينية', logo: '/media/images/logos/airlines/Air_China_logo.svg' }
  };

  var VALID_FILTERS = ['all', 'package', 'flight', 'hotel', 'umrah', 'offer'];
  var FALLBACK_IMAGE = '/media/images/resources/resources-1.jpg';

  var state = {
    items: [],
    filter: 'all',
    search: '',
    budget: null,
    sort: 'featured',
    airlineMap: {},
    modalItem: null,
    lastFocus: null,
    initialId: '',
    loaded: false
  };

  function T(key, fallback) {
    if (typeof window.danahT === 'function') return window.danahT(key, fallback);
    return (fallback !== undefined) ? fallback : key;
  }

  function lang() {
    return document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function textVal(value) {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    if (typeof value === 'object') {
      var isAr = lang() === 'ar';
      return isAr
        ? (value.ar || value.titleAr || value.en || value.title || '')
        : (value.en || value.title || value.ar || value.titleAr || '');
    }
    return '';
  }

  function rawText(value) {
    if (value == null) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (typeof value === 'object') {
      return [value.en, value.ar, value.title, value.titleAr].filter(Boolean).join(' ');
    }
    return '';
  }

  function num(value) {
    if (typeof value === 'number') return isFinite(value) ? value : 0;
    if (value == null) return 0;
    var parsed = parseFloat(String(value).replace(/[^\d.-]/g, ''));
    return isNaN(parsed) ? 0 : parsed;
  }

  function money(amount) {
    var cur = T('checkout.currency', 'SAR');
    return cur + ' ' + (isFinite(amount) ? amount : 0).toLocaleString('en-US', {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    });
  }

  function normalizeCategory(raw) {
    var s = String(raw || 'package').toLowerCase();
    if (s.indexOf('flight') !== -1) return 'flight';
    if (s.indexOf('hotel') !== -1) return 'hotel';
    if (s.indexOf('umrah') !== -1) return 'umrah';
    if (s.indexOf('offer') !== -1 || s.indexOf('deal') !== -1) return 'offer';
    return 'package';
  }

  function mergedAirlines(list) {
    var map = {};
    Object.keys(FALLBACK_AIRLINES).forEach(function (code) {
      map[code] = Object.assign({ code: code, iata: code }, FALLBACK_AIRLINES[code]);
    });
    (list || []).forEach(function (a) {
      var code = String(a.code || a.iata || a.id || '').toUpperCase();
      if (!code) return;
      map[code] = Object.assign({}, map[code] || { code: code, iata: code }, a, { code: code });
    });
    return map;
  }

  function normalizeProduct(raw) {
    var pricing = raw.pricing || {};
    var base = num(pricing.baseFare_SAR != null ? pricing.baseFare_SAR
      : (pricing.base_SAR != null ? pricing.base_SAR : raw.base));
    var tax = num(pricing.tax_SAR != null ? pricing.tax_SAR : raw.tax);
    var total = num(pricing.total_SAR != null ? pricing.total_SAR
      : (raw.total != null ? raw.total
        : (raw.price_SAR != null ? raw.price_SAR : (raw.price && raw.price.amount))));
    if (!total && base) total = base + tax;

    var code = String(raw.airlineCode || (raw.carrier && raw.carrier.code) || '').toUpperCase();

    return {
      id: raw.id,
      collection: 'products',
      category: normalizeCategory(raw.category || raw.type || 'package'),
      status: raw.status || 'active',
      featured: !!raw.featured,
      title: raw.title || '',
      titleAr: raw.titleAr || raw.title_ar || (raw.title && typeof raw.title === 'object' ? raw.title.ar : ''),
      destination: textVal(raw.destination) || textVal(raw.location && raw.location.country) || '',
      duration: textVal(raw.duration) || '',
      image: raw.image || (raw.media && raw.media.thumbnail) || raw.image_url || FALLBACK_IMAGE,
      airlineCode: code,
      airlineLogo: raw.airlineLogo || (raw.carrier && raw.carrier.logo) || '',
      airlineName: raw.airline || raw.airlineName || (raw.carrier && raw.carrier.airline) || '',
      flightNumber: raw.flight || raw.flightNumber || (raw.carrier && raw.carrier.flightNumber) || '',
      route: raw.route || null,
      distanceKm: raw.distanceKm || null,
      base: base,
      tax: tax,
      total: total,
      description: raw.description || raw.summary || raw.tagline || '',
      descriptionAr: raw.descriptionAr || raw.summaryAr || '',
      amenities: raw.amenities || raw.features || [],
      inclusions: raw.inclusions || []
    };
  }

  function normalizeInventory(raw) {
    var pricing = raw.pricing || {};
    var route = raw.route || {};
    var origin = String(route.origin || raw.origin || '').toUpperCase();
    var destCode = String(route.destination || raw.destinationCode || '').toUpperCase();
    var flightNo = raw.flight || raw.flightNumber || (raw.carrier && raw.carrier.flightNumber) || '';

    var base = num(pricing.baseFare_SAR != null ? pricing.baseFare_SAR
      : (pricing.base_SAR != null ? pricing.base_SAR : raw.base));
    var tax = num(pricing.tax_SAR != null ? pricing.tax_SAR : raw.tax);
    var total = num(pricing.total_SAR != null ? pricing.total_SAR
      : (raw.total != null ? raw.total : raw.price_SAR));
    if (!total && base) total = base + tax;

    var code = raw.airlineCode || (raw.carrier && raw.carrier.code) || '';
    if (!code && flightNo) {
      var m = String(flightNo).match(/^([A-Z0-9]{2})/i);
      code = m ? m[1] : '';
    }
    code = String(code).toUpperCase();

    var fallbackTitle = origin && destCode ? origin + ' → ' + destCode : '';
    var fallbackTitleAr = origin && destCode ? origin + ' ← ' + destCode : fallbackTitle;

    return {
      id: raw.id,
      collection: 'inventory',
      category: normalizeCategory(raw.category || raw.type || 'flight'),
      status: raw.status || 'active',
      featured: !!raw.featured,
      title: raw.title || fallbackTitle,
      titleAr: raw.titleAr || raw.title_ar || fallbackTitleAr,
      destination: textVal(raw.destination) || destCode,
      duration: textVal(raw.duration) || '',
      image: raw.image || (raw.media && raw.media.thumbnail) || FALLBACK_IMAGE,
      airlineCode: code,
      airlineLogo: raw.airlineLogo || (raw.carrier && raw.carrier.logo) || '',
      airlineName: raw.airline || raw.airlineName || (raw.carrier && raw.carrier.airline) || '',
      flightNumber: flightNo,
      route: { origin: origin, destination: destCode },
      distanceKm: raw.distanceKm || null,
      base: base,
      tax: tax,
      total: total,
      description: raw.description || raw.summary || '',
      descriptionAr: raw.descriptionAr || raw.summaryAr || '',
      amenities: raw.amenities || raw.features || [],
      inclusions: raw.inclusions || []
    };
  }

  function localizedTitle(item) {
    var isAr = lang() === 'ar';
    var en = textVal(item.title);
    var ar = textVal(item.titleAr);
    return isAr ? (ar || en) : (en || ar);
  }

  function localizedDescription(item) {
    var isAr = lang() === 'ar';
    var en = textVal(item.description);
    var ar = textVal(item.descriptionAr);
    return isAr ? (ar || en) : (en || ar);
  }

  function localizedList(list) {
    if (!Array.isArray(list)) return [];
    return list.map(function (item) { return textVal(item); }).filter(Boolean);
  }

  function airlineDisplayName(item) {
    var reg = state.airlineMap[item.airlineCode];
    if (lang() === 'ar') {
      return (reg && reg.nameAr) || item.airlineName || item.airlineCode || T('room.airlineFallback', 'Danah Partner Airline');
    }
    return (reg && reg.nameEn) || item.airlineName || item.airlineCode || T('room.airlineFallback', 'Danah Partner Airline');
  }

  function airlineLogoFor(item) {
    if (item.airlineLogo) return item.airlineLogo;
    var reg = state.airlineMap[item.airlineCode];
    return (reg && reg.logo) || '';
  }

  function durationMinutes(text) {
    var s = String(text || '').toLowerCase();
    var mins = 0;
    var dayMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:d|day|days|يوم|أيام|ايام)/);
    if (dayMatch) mins += parseFloat(dayMatch[1]) * 1440;
    var hourMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hour|hours|س|ساعة)/);
    if (hourMatch) mins += parseFloat(hourMatch[1]) * 60;
    var minMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:m|min|minute|minutes|د|دقيقة)/);
    if (minMatch) mins += parseFloat(minMatch[1]);
    if (!mins) {
      var n = parseFloat(s);
      if (isFinite(n)) mins = n;
    }
    return mins || Number.MAX_SAFE_INTEGER;
  }

  function getFilteredItems() {
    var query = state.search.trim().toLowerCase();
    var budget = state.budget;
    var items = state.items.filter(function (item) {
      if (state.filter !== 'all' && item.category !== state.filter) return false;
      if (budget != null && isFinite(budget) && item.total > budget) return false;
      if (query) {
        var haystack = [
          rawText(item.title), rawText(item.titleAr), rawText(item.destination),
          item.destination, item.airlineName, item.airlineCode, item.flightNumber,
          item.route ? (item.route.origin + ' ' + item.route.destination) : '',
          item.category
        ].join(' ').toLowerCase();
        if (haystack.indexOf(query) === -1) return false;
      }
      return true;
    });

    items.sort(function (a, b) {
      if (state.sort === 'priceAsc') return a.total - b.total;
      if (state.sort === 'priceDesc') return b.total - a.total;
      if (state.sort === 'duration') {
        return durationMinutes(a.duration) - durationMinutes(b.duration) || a.total - b.total;
      }
      return Number(b.featured) - Number(a.featured) || a.total - b.total;
    });
    return items;
  }

  function cardHtml(item) {
    var id = encodeURIComponent(item.id);
    var title = esc(localizedTitle(item));
    var category = esc(T('room.cat.' + item.category, item.category));
    var destination = esc(item.destination);
    var duration = esc(item.duration);
    var airlineName = esc(airlineDisplayName(item));
    var logo = airlineLogoFor(item);
    var isFlight = item.category === 'flight';
    var detailsHref = isFlight
      ? '/package_details/?id=' + id + '&collection=inventory'
      : '/package_details/?id=' + id;
    var bookHref = '/checkout/?cartId=' + id + '&collection=' + encodeURIComponent(item.collection);

    return '' +
      '<div class="col-md-6 col-lg-4">' +
        '<article class="room-card">' +
          '<div class="room-card-media">' +
            '<img src="' + esc(item.image) + '" alt="' + title + '" loading="lazy" ' +
              'onerror="this.onerror=null;this.src=\'' + FALLBACK_IMAGE + '\';">' +
            '<span class="room-badge">' + category + '</span>' +
            (item.featured ? '<span class="room-featured">' + esc(T('room.card.featured', 'Featured')) + '</span>' : '') +
          '</div>' +
          '<div class="room-card-body">' +
            ((isFlight || logo) && (airlineName || logo)
              ? '<div class="room-airline">' +
                  (logo ? '<img src="' + esc(logo) + '" alt="' + airlineName + '" loading="lazy" onerror="this.style.display=\'none\'">' : '') +
                  '<span>' + airlineName + (item.airlineCode ? ' · ' + esc(item.airlineCode) : '') + '</span>' +
                '</div>'
              : '') +
            '<h3 class="room-card-title">' + title + '</h3>' +
            '<div class="room-card-meta">' +
              (destination ? '<span><i class="fas fa-location-dot me-1" aria-hidden="true"></i>' + destination + '</span>' : '') +
              (duration ? '<span><i class="fas fa-clock me-1" aria-hidden="true"></i>' + duration + '</span>' : '') +
              (item.flightNumber ? '<span><i class="fas fa-plane me-1" aria-hidden="true"></i>' + esc(item.flightNumber) + '</span>' : '') +
            '</div>' +
            '<div class="room-price-row">' +
              '<span class="room-price">' + esc(money(item.total)) + '</span>' +
              '<div class="room-vat-note">' + esc(T('room.card.vatIncluded', 'Incl. 15% VAT')) + '</div>' +
            '</div>' +
            '<div class="room-card-actions">' +
              '<button type="button" class="room-quick-spec" data-id="' + esc(item.id) + '" ' +
                'data-collection="' + esc(item.collection) + '">' +
                '<i class="fas fa-bolt" aria-hidden="true"></i> ' +
                esc(T('room.card.quickSpec', 'Quick Spec')) +
              '</button>' +
              '<div class="room-card-actions-row">' +
                '<a href="' + detailsHref + '" class="btn-outline">' + esc(T('room.card.details', 'View Details')) + '</a>' +
                '<a href="' + bookHref + '" class="btn-blue">' + esc(T('room.card.book', 'Book Now')) + '</a>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</article>' +
      '</div>';
  }

  function render() {
    var grid = document.getElementById('room-grid');
    if (!grid) return;
    var filtered = getFilteredItems();
    var summary = document.getElementById('room-summary');
    var empty = document.getElementById('room-empty');

    if (summary) {
      summary.textContent = T('room.results', '{count} trips available').replace('{count}', String(filtered.length));
    }

    if (!filtered.length) {
      grid.innerHTML = '';
      if (empty) empty.style.display = 'block';
      return;
    }

    if (empty) empty.style.display = 'none';
    grid.innerHTML = filtered.map(cardHtml).join('');
  }

  function showLoadError() {
    var grid = document.getElementById('room-grid');
    var empty = document.getElementById('room-empty');
    var summary = document.getElementById('room-summary');
    if (empty) empty.style.display = 'none';
    if (summary) summary.textContent = '';
    if (!grid) return;
    grid.innerHTML = '<div class="col-12"><div class="room-empty">' +
      '<i class="fas fa-triangle-exclamation mb-3" style="font-size:1.8rem;color:var(--amber);" aria-hidden="true"></i>' +
      '<h2 class="h5 fw-bold" style="color:var(--text-h);">' + esc(T('room.error.title', 'Unable to load the catalog')) + '</h2>' +
      '<p style="font-size:.88rem;">' + esc(T('room.error.desc', 'Please refresh the page or try again shortly.')) + '</p>' +
      '</div></div>';
  }

  function renderModal() {
    var item = state.modalItem;
    var body = document.getElementById('room-modal-body');
    if (!item || !body) return;

    var title = esc(localizedTitle(item));
    var description = localizedDescription(item);
    var isFlight = item.category === 'flight';
    var detailsHref = isFlight
      ? '/package_details/?id=' + encodeURIComponent(item.id) + '&collection=inventory'
      : '/package_details/?id=' + encodeURIComponent(item.id);
    var bookHref = '/checkout/?cartId=' + encodeURIComponent(item.id) +
      '&collection=' + encodeURIComponent(item.collection);
    var logo = airlineLogoFor(item);
    var airlineName = esc(airlineDisplayName(item));

    var specs = [];
    if (item.destination) specs.push({ label: T('room.modal.destination', 'Destination'), value: item.destination });
    if (item.duration) specs.push({ label: T('room.modal.duration', 'Duration'), value: item.duration });
    specs.push({ label: T('room.modal.category', 'Category'), value: T('room.cat.' + item.category, item.category) });
    if (item.airlineCode || item.airlineName) {
      specs.push({
        label: T('room.modal.airline', 'Airline'),
        value: airlineDisplayName(item) + (item.airlineCode ? ' · ' + item.airlineCode : '')
      });
    }
    if (item.flightNumber) specs.push({ label: T('room.modal.flightNumber', 'Flight number'), value: item.flightNumber });
    if (item.route && item.route.origin && item.route.destination) {
      specs.push({
        label: T('room.modal.route', 'Route'),
        value: item.route.origin + ' → ' + item.route.destination
      });
    }
    if (item.distanceKm) {
      specs.push({
        label: T('room.modal.distance', 'Distance'),
        value: Number(item.distanceKm).toLocaleString('en-US') + ' ' + T('room.km', 'km')
      });
    }

    var highlights = localizedList(item.amenities);
    if (!highlights.length) highlights = localizedList(item.inclusions);
    var highlightsHtml = highlights.length
      ? highlights.map(function (line) {
          return '<li><i class="fas fa-check-circle" aria-hidden="true"></i><span>' + esc(line) + '</span></li>';
        }).join('')
      : '<li><i class="fas fa-circle-info" style="color:var(--text-muted);" aria-hidden="true"></i><span>' +
          esc(T('room.modal.noHighlights', 'Highlights are confirmed by our concierge.')) + '</span></li>';

    body.innerHTML = '' +
      '<div class="room-modal-hero">' +
        '<img src="' + esc(item.image) + '" alt="' + title + '" ' +
          'onerror="this.onerror=null;this.src=\'' + FALLBACK_IMAGE + '\';">' +
      '</div>' +
      '<div class="d-flex flex-wrap align-items-center gap-2 mb-2">' +
        '<span class="badge" style="background:rgba(59,130,246,.12);color:var(--blue);padding:6px 10px;border-radius:99px;font-size:.7rem;font-weight:800;">' +
          esc(T('room.cat.' + item.category, item.category)) + '</span>' +
        (item.featured
          ? '<span class="badge" style="background:rgba(245,158,11,.16);color:#B45309;padding:6px 10px;border-radius:99px;font-size:.7rem;font-weight:800;">' +
              esc(T('room.card.featured', 'Featured')) + '</span>'
          : '') +
        (logo
          ? '<span class="room-airline"><img src="' + esc(logo) + '" alt="' + airlineName + '" ' +
              'onerror="this.style.display=\'none\'"><span>' + airlineName + '</span></span>'
          : '') +
      '</div>' +
      '<h2 id="room-modal-title" class="h4 fw-bold mb-2" style="font-family:var(--ff-head);color:var(--text-h);">' + title + '</h2>' +
      (description
        ? '<p class="mb-3" style="font-size:.88rem;line-height:1.7;color:var(--text-p);">' + esc(description) + '</p>'
        : '') +
      '<div class="room-spec-grid">' +
        specs.map(function (spec) {
          return '<div class="room-spec-item">' +
            '<div class="room-spec-label">' + esc(spec.label) + '</div>' +
            '<div class="room-spec-value">' + esc(spec.value) + '</div>' +
          '</div>';
        }).join('') +
      '</div>' +
      '<h3 class="h6 fw-bold mb-2" style="font-family:var(--ff-head);color:var(--text-h);">' +
        esc(T('room.modal.pricing', 'Price breakdown')) + '</h3>' +
      '<div class="room-modal-price">' +
        '<div class="room-modal-price-row"><span>' + esc(T('room.modal.baseFare', 'Base fare')) + '</span><span>' + esc(money(item.base)) + '</span></div>' +
        '<div class="room-modal-price-row"><span>' + esc(T('room.modal.tax', 'VAT (15%)')) + '</span><span>' + esc(money(item.tax)) + '</span></div>' +
        '<div class="room-modal-price-row total"><span>' + esc(T('room.modal.total', 'Total')) + '</span><strong>' + esc(money(item.total)) + '</strong></div>' +
      '</div>' +
      '<h3 class="h6 fw-bold mt-3 mb-2" style="font-family:var(--ff-head);color:var(--text-h);">' +
        esc(T('room.modal.highlights', 'Trip highlights')) + '</h3>' +
      '<ul class="room-highlights">' + highlightsHtml + '</ul>' +
      '<div class="room-modal-actions">' +
        '<a href="' + detailsHref + '" class="btn-outline">' + esc(T('room.modal.viewDetails', 'Full Details')) + '</a>' +
        '<a href="' + bookHref + '" class="btn-blue">' + esc(T('room.modal.bookNow', 'Book Now')) + '</a>' +
      '</div>';
  }

  function openModal(item) {
    state.modalItem = item;
    state.lastFocus = document.activeElement;
    renderModal();
    var modal = document.getElementById('room-modal');
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    var closeBtn = document.getElementById('room-modal-close');
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    var modal = document.getElementById('room-modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    state.modalItem = null;
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      state.lastFocus.focus();
    }
  }

  function updatePillUI() {
    document.querySelectorAll('.room-pill').forEach(function (pill) {
      pill.classList.toggle('is-active', pill.getAttribute('data-filter') === state.filter);
    });
  }

  function bindControls() {
    var searchInput = document.getElementById('room-search');
    var budgetInput = document.getElementById('room-budget');
    var sortSelect = document.getElementById('room-sort');
    var resetBtn = document.getElementById('room-reset');
    var grid = document.getElementById('room-grid');
    var modal = document.getElementById('room-modal');
    var modalClose = document.getElementById('room-modal-close');

    document.querySelectorAll('.room-pill').forEach(function (pill) {
      pill.addEventListener('click', function () {
        var next = pill.getAttribute('data-filter') || 'all';
        if (VALID_FILTERS.indexOf(next) === -1) next = 'all';
        state.filter = next;
        updatePillUI();
        render();
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.search = searchInput.value || '';
        render();
      });
    }

    if (budgetInput) {
      var onBudget = function () {
        var raw = budgetInput.value;
        if (raw === '') {
          state.budget = null;
        } else {
          var parsed = parseFloat(raw);
          state.budget = isFinite(parsed) ? parsed : null;
        }
        render();
      };
      budgetInput.addEventListener('input', onBudget);
      budgetInput.addEventListener('change', onBudget);
    }

    if (sortSelect) {
      sortSelect.addEventListener('change', function () {
        state.sort = sortSelect.value || 'featured';
        render();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.filter = 'all';
        state.search = '';
        state.budget = null;
        state.sort = 'featured';
        if (searchInput) searchInput.value = '';
        if (budgetInput) budgetInput.value = '';
        if (sortSelect) sortSelect.value = 'featured';
        updatePillUI();
        render();
      });
    }

    if (grid) {
      grid.addEventListener('click', function (e) {
        if (!e.target || typeof e.target.closest !== 'function') return;
        var btn = e.target.closest('.room-quick-spec');
        if (!btn) return;
        var id = btn.getAttribute('data-id');
        var collection = btn.getAttribute('data-collection');
        var item = state.items.find(function (x) {
          return x.id === id && x.collection === collection;
        });
        if (item) openModal(item);
      });
    }

    if (modalClose) modalClose.addEventListener('click', closeModal);
    if (modal) {
      modal.addEventListener('click', function (e) {
        if (e.target && e.target.getAttribute && e.target.getAttribute('data-room-modal-close') !== null) {
          closeModal();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && !modal.hidden) closeModal();
    });

    window.addEventListener('danah-lang-change', function () {
      if (state.loaded) render();
      if (state.modalItem) renderModal();
    });
  }

  function waitForDb(timeoutMs) {
    return new Promise(function (resolve) {
      var started = Date.now();
      (function poll() {
        var db = window.DanahFirebase && window.DanahFirebase.db;
        if (db) return resolve(db);
        if (Date.now() - started > timeoutMs) return resolve(null);
        setTimeout(poll, 120);
      })();
    });
  }

  async function loadCatalog() {
    var db = await waitForDb(8000);
    if (!db) {
      showLoadError();
      return;
    }

    try {
      var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
      var readCollection = async function (name) {
        try {
          var snap = await mod.getDocs(mod.collection(db, name));
          var rows = [];
          snap.forEach(function (d) { rows.push(Object.assign({ id: d.id }, d.data())); });
          return rows;
        } catch (err) {
          console.warn('[ProductRoom] Could not read ' + name, err);
          return [];
        }
      };

      var results = await Promise.all([
        readCollection('products'),
        readCollection('inventory'),
        readCollection('airlines')
      ]);

      var products = results[0];
      var inventory = results[1];
      var airlines = results[2];

      state.airlineMap = mergedAirlines(airlines);
      state.items = products.map(normalizeProduct).concat(inventory.map(normalizeInventory))
        .filter(function (item) { return item.status === 'active'; });
      state.loaded = true;

      render();

      if (state.initialId) {
        var initial = state.items.find(function (x) { return x.id === state.initialId; });
        if (initial) {
          openModal(initial);
          try { sessionStorage.removeItem('pending_package'); } catch (_) {}
        }
      }
    } catch (err) {
      console.error('[ProductRoom] Catalog load failed:', err);
      showLoadError();
    }
  }

  function init() {
    var grid = document.getElementById('room-grid');
    if (!grid) return;

    try {
      var params = new URLSearchParams(window.location.search);
      var cat = (params.get('category') || '').toLowerCase();
      if (VALID_FILTERS.indexOf(cat) !== -1) state.filter = cat;

      var rawId = (params.get('id') || '').trim();
      if (!rawId) {
        try { rawId = (sessionStorage.getItem('pending_package') || '').trim(); } catch (_) {}
      }
      state.initialId = /^[A-Za-z0-9_.\-]{1,128}$/.test(rawId) ? rawId : '';
    } catch (_) {}

    bindControls();
    updatePillUI();
    if (state.filter !== 'all') {
      // Reflect URL-selected pill before data arrives.
      document.querySelectorAll('.room-pill').forEach(function (pill) {
        pill.classList.toggle('is-active', pill.getAttribute('data-filter') === state.filter);
      });
    }

    loadCatalog();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
