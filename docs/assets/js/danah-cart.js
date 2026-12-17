/* ============================================================
   DANAH TRAVEL — GLOBAL PERSISTENT SHOPPING CART (EN / AR)
   Path: ./src/assets/js/danah-cart.js
   Storage: localStorage['danah_cart_v1']
   Public for both guests and signed-in users (SNB QA compliant).
   All monetary values are strictly in SAR with zero added fees.
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'danah_cart_v1';
  var MAX_ITEM_QTY = 10;
  var FOREIGN_CURRENCY_RE = /\b(USD|EUR|GBP|AED|JOD|KWD|BHD|QAR|OMR|EGP|TRY|CAD|AUD|CHF|JPY)\b/i;

  var I18N = {
    en: {
      title: 'Your Trip Cart',
      empty: 'Your trip cart is empty.',
      browse: 'Browse Packages',
      total: 'Total',
      feeNote: 'All prices in SAR · Zero extra payment fees',
      checkout: 'Proceed to Checkout',
      clear: 'Clear Cart',
      close: 'Close cart',
      openAria: 'Open trip cart',
      addToCart: 'Add to Cart',
      added: 'Added ✓',
      addedToast: 'Added to cart',
      removedToast: 'Item removed from cart',
      clearedToast: 'Cart cleared',
      remove: 'Remove item',
      decrease: 'Decrease quantity',
      increase: 'Increase quantity',
      each: 'each',
      currency: 'SAR',
      types: {
        package: 'Package',
        umrah: 'Umrah',
        offer: 'Offer',
        hotel: 'Hotel',
        flight: 'Flight Fare',
        visa: 'Visa Service',
        service: 'Service'
      },
      viewCart: 'View Cart'
    },
    ar: {
      title: 'سلة رحلتك',
      empty: 'سلة رحلتك فارغة حالياً.',
      browse: 'تصفح الباقات',
      total: 'الإجمالي',
      feeNote: 'جميع الأسعار بالريال السعودي · بدون رسوم إضافية',
      checkout: 'المتابعة للدفع',
      clear: 'إفراغ السلة',
      close: 'إغلاق السلة',
      openAria: 'فتح سلة الرحلات',
      addToCart: 'أضف إلى السلة',
      added: 'تمت الإضافة ✓',
      addedToast: 'تمت الإضافة إلى السلة',
      removedToast: 'تم حذف العنصر من السلة',
      clearedToast: 'تم إفراغ السلة',
      remove: 'حذف العنصر',
      decrease: 'تقليل الكمية',
      increase: 'زيادة الكمية',
      each: 'للوحدة',
      currency: 'ر.س',
      types: {
        package: 'باقة',
        umrah: 'عمرة',
        offer: 'عرض',
        hotel: 'فندق',
        flight: 'تذكرة طيران',
        visa: 'خدمة تأشيرة',
        service: 'خدمة'
      },
      viewCart: 'عرض السلة'
    }
  };

  function activeLang() {
    try {
      var stored = localStorage.getItem('danah-lang');
      if (stored === 'ar' || stored === 'en') return stored;
    } catch (_) {}
    var attr = document.documentElement.getAttribute('lang');
    return attr === 'ar' ? 'ar' : 'en';
  }

  function t(key, fallback) {
    var lang = activeLang();
    var dict = I18N[lang] || I18N.en;
    var parts = String(key || '').split('.');
    var cur = dict;
    for (var i = 0; i < parts.length; i++) {
      if (cur && Object.prototype.hasOwnProperty.call(cur, parts[i])) {
        cur = cur[parts[i]];
      } else {
        cur = null;
        break;
      }
    }
    if (typeof cur === 'string') return cur;
    return fallback !== undefined ? fallback : key;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeHref(url) {
    var s = String(url || '').trim();
    if (/^\/[^\/]/.test(s) || s === '/' || /^https?:\/\//i.test(s)) return s;
    return '/packages_pricing/';
  }

  function normalizeDigits(str) {
    return String(str || '').replace(/[\u0660-\u0669]/g, function (d) {
      return String(d.charCodeAt(0) - 0x0660);
    }).replace(/\u066B/g, '.').replace(/\u066C/g, '');
  }

  function parseSarAmount(rawText) {
    if (typeof rawText === 'number') {
      return isFinite(rawText) && rawText > 0 ? Math.round(rawText * 100) / 100 : NaN;
    }
    var txt = normalizeDigits(rawText).replace(/\s+/g, ' ').trim();
    if (!txt) return NaN;
    if (FOREIGN_CURRENCY_RE.test(txt) && !/\bSAR\b|ر\.س/i.test(txt)) return NaN;
    var m = txt.match(/(?:SAR|ر\.س)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i)
      || txt.match(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:SAR|ر\.س)/i)
      || txt.match(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)/);
    if (!m) return NaN;
    var n = parseFloat(m[1].replace(/,/g, ''));
    return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : NaN;
  }

  function money(value) {
    var num = parseFloat(value);
    if (!isFinite(num)) num = 0;
    return 'SAR ' + num.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function slugId(raw) {
    return String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9_\-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
  }

  /* ---------- Storage ---------- */
  function readStore() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (item) {
        return item && typeof item.id === 'string' && item.id.length > 0 &&
          typeof item.unitPriceSar === 'number' && isFinite(item.unitPriceSar) && item.unitPriceSar > 0 &&
          typeof item.qty === 'number' && isFinite(item.qty) && item.qty >= 1;
      }).map(function (item) {
        return {
          id: item.id.slice(0, 128),
          cartId: typeof item.cartId === 'string' ? item.cartId.slice(0, 128) : '',
          collection: typeof item.collection === 'string' ? item.collection.slice(0, 60) : 'products',
          type: typeof item.type === 'string' ? item.type.slice(0, 30) : 'package',
          title: String(item.title || 'Travel Package').slice(0, 140),
          titleAr: String(item.titleAr || item.title || 'باقة سفر').slice(0, 140),
          subtitle: String(item.subtitle || '').slice(0, 140),
          subtitleAr: String(item.subtitleAr || item.subtitle || '').slice(0, 140),
          unitPriceSar: Math.round(item.unitPriceSar * 100) / 100,
          qty: Math.min(MAX_ITEM_QTY, Math.max(1, Math.floor(item.qty))),
          url: safeHref(item.url || '/packages_pricing/')
        };
      });
    } catch (_) {
      return [];
    }
  }

  function writeStore(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (_) {}
  }

  function emitUpdate(items) {
    try {
      window.dispatchEvent(new CustomEvent('danah-cart-updated', {
        detail: {
          items: items,
          count: sumCount(items),
          totalSar: sumTotal(items)
        }
      }));
    } catch (_) {}
  }

  function sumCount(items) {
    return items.reduce(function (acc, it) { return acc + (it.qty || 0); }, 0);
  }

  function sumTotal(items) {
    var total = items.reduce(function (acc, it) { return acc + (it.unitPriceSar * it.qty); }, 0);
    return Math.round(total * 100) / 100;
  }

  /* ---------- Toast ---------- */
  var toastTimer = null;
  function showCartToast(msg, withAction) {
    var existing = document.getElementById('danah-cart-toast');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    if (toastTimer) clearTimeout(toastTimer);

    var el = document.createElement('div');
    el.id = 'danah-cart-toast';
    el.className = 'danah-cart-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');

    var icon = document.createElement('i');
    icon.className = 'fas fa-circle-check';
    icon.setAttribute('aria-hidden', 'true');
    el.appendChild(icon);

    var textSpan = document.createElement('span');
    textSpan.textContent = msg;
    el.appendChild(textSpan);

    if (withAction) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'danah-cart-toast-btn';
      btn.textContent = t('viewCart');
      btn.addEventListener('click', function () {
        if (el.parentNode) el.parentNode.removeChild(el);
        toggleCart(true);
      });
      el.appendChild(btn);
    }

    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-visible'); });
    toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 280);
    }, 3200);
  }

  function pulseBadge() {
    var icon = document.getElementById('cart-icon');
    var badge = document.getElementById('cart-count');
    var mobBadge = document.getElementById('cart-count-mobile');
    [icon, badge, mobBadge].forEach(function (node) {
      if (!node) return;
      node.classList.remove('cart-pulse');
      void node.offsetWidth;
      node.classList.add('cart-pulse');
      setTimeout(function () { node.classList.remove('cart-pulse'); }, 500);
    });
  }

  /* ---------- Core API ---------- */
  function getItems() {
    return readStore();
  }

  function getCount() {
    return sumCount(readStore());
  }

  function getTotalSar() {
    return sumTotal(readStore());
  }

  function addItem(rawItem) {
    if (!rawItem) return false;
    var price = parseSarAmount(rawItem.unitPriceSar);
    if (!isFinite(price) || price <= 0) return false;

    var qtyAdd = parseInt(rawItem.qty, 10);
    if (!isFinite(qtyAdd) || qtyAdd < 1) qtyAdd = 1;

    var rawId = String(rawItem.id || rawItem.cartId || '').trim();
    if (!rawId) {
      rawId = (rawItem.type || 'item') + '-' + slugId(rawItem.title || 'travel') + '-' + Math.round(price);
    }

    var items = readStore();
    var existing = null;
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === rawId) {
        existing = items[i];
        break;
      }
    }

    var title = String(rawItem.title || 'Travel Package').trim();
    var titleAr = String(rawItem.titleAr || title).trim();

    if (existing) {
      existing.qty = Math.min(MAX_ITEM_QTY, existing.qty + qtyAdd);
      existing.unitPriceSar = price;
      if (rawItem.cartId) existing.cartId = String(rawItem.cartId);
      if (rawItem.collection) existing.collection = String(rawItem.collection);
      if (rawItem.title) existing.title = title;
      if (rawItem.titleAr) existing.titleAr = titleAr;
    } else {
      items.push({
        id: rawId.slice(0, 128),
        cartId: rawItem.cartId ? String(rawItem.cartId).slice(0, 128) : '',
        collection: rawItem.collection ? String(rawItem.collection).slice(0, 60) : 'products',
        type: rawItem.type ? String(rawItem.type).slice(0, 30) : 'package',
        title: title.slice(0, 140),
        titleAr: titleAr.slice(0, 140),
        subtitle: String(rawItem.subtitle || '').slice(0, 140),
        subtitleAr: String(rawItem.subtitleAr || rawItem.subtitle || '').slice(0, 140),
        unitPriceSar: price,
        qty: Math.min(MAX_ITEM_QTY, qtyAdd),
        url: safeHref(rawItem.url || window.location.pathname + window.location.search)
      });
    }

    writeStore(items);
    render();
    pulseBadge();
    emitUpdate(items);

    var displayTitle = activeLang() === 'ar' ? titleAr : title;
    showCartToast(t('addedToast') + ': ' + displayTitle + ' (' + money(price) + ')', true);
    return true;
  }

  function updateQty(id, delta) {
    var items = readStore();
    var next = [];
    var changed = false;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.id === id) {
        changed = true;
        var q = it.qty + delta;
        if (q >= 1) {
          it.qty = Math.min(MAX_ITEM_QTY, q);
          next.push(it);
        }
      } else {
        next.push(it);
      }
    }
    if (!changed) return;
    writeStore(next);
    render();
    emitUpdate(next);
  }

  function removeItem(id, opts) {
    var items = readStore();
    var next = items.filter(function (it) { return it.id !== id; });
    if (next.length === items.length) return;
    writeStore(next);
    render();
    emitUpdate(next);
    if (!(opts && opts.silent)) showCartToast(t('removedToast'), false);
  }

  function removeByCartId(cartId, opts) {
    if (!cartId) return;
    var items = readStore();
    var next = items.filter(function (it) {
      return it.cartId !== cartId && it.id !== cartId;
    });
    if (next.length === items.length) return;
    writeStore(next);
    render();
    emitUpdate(next);
    if (!(opts && opts.silent)) showCartToast(t('removedToast'), false);
  }

  function clear(opts) {
    writeStore([]);
    render();
    emitUpdate([]);
    if (!(opts && opts.silent)) showCartToast(t('clearedToast'), false);
  }

  function goToCheckout() {
    var items = readStore();
    if (!items.length) return;
    if (items.length === 1 && items[0].cartId) {
      window.location.href = '/checkout/?cartId=' + encodeURIComponent(items[0].cartId) +
        '&collection=' + encodeURIComponent(items[0].collection || 'products') +
        '&qty=' + encodeURIComponent(items[0].qty || 1);
      return;
    }
    window.location.href = '/checkout/?source=cart';
  }

  /* ---------- UI Rendering ---------- */
  function translateStaticDrawer() {
    var nodes = document.querySelectorAll('[data-cart-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-cart-i18n');
      nodes[i].textContent = t(key, nodes[i].textContent);
    }
    var ariaNodes = document.querySelectorAll('[data-cart-i18n-aria]');
    for (var j = 0; j < ariaNodes.length; j++) {
      var aKey = ariaNodes[j].getAttribute('data-cart-i18n-aria');
      ariaNodes[j].setAttribute('aria-label', t(aKey));
    }
    var icon = document.getElementById('cart-icon');
    if (icon) {
      icon.setAttribute('aria-label', t('openAria'));
      icon.setAttribute('title', t('title'));
    }
  }

  function typeIconClass(type) {
    switch (type) {
      case 'umrah': return 'fa-kaaba';
      case 'hotel': return 'fa-hotel';
      case 'flight': return 'fa-plane-departure';
      case 'visa': return 'fa-passport';
      case 'offer': return 'fa-tags';
      default: return 'fa-suitcase-rolling';
    }
  }

  function render() {
    var items = readStore();
    var count = sumCount(items);
    var total = sumTotal(items);
    var isAr = activeLang() === 'ar';

    translateStaticDrawer();

    var badge = document.getElementById('cart-count');
    if (badge) {
      badge.textContent = String(count);
      badge.classList.toggle('is-empty', count === 0);
      badge.setAttribute('data-count', String(count));
    }

    var mobBadge = document.getElementById('cart-count-mobile');
    if (mobBadge) {
      mobBadge.textContent = String(count);
      mobBadge.classList.toggle('is-empty', count === 0);
      mobBadge.setAttribute('data-count', String(count));
    }

    var drawerCount = document.getElementById('cart-drawer-count');
    if (drawerCount) drawerCount.textContent = '(' + count + ')';

    var totalEl = document.getElementById('cart-total');
    if (totalEl) totalEl.textContent = money(total);

    var checkoutBtn = document.getElementById('cart-checkout-btn');
    if (checkoutBtn) checkoutBtn.disabled = count === 0;

    var clearBtn = document.getElementById('cart-clear-btn');
    if (clearBtn) clearBtn.style.display = count > 0 ? 'inline-flex' : 'none';

    var listEl = document.getElementById('cart-items-list');
    if (!listEl) return;

    if (!items.length) {
      listEl.innerHTML =
        '<div class="cart-empty-state">' +
          '<i class="fas fa-plane-slash" aria-hidden="true"></i>' +
          '<p>' + esc(t('empty')) + '</p>' +
          '<a href="/packages_pricing/" class="btn-outline cart-empty-cta">' + esc(t('browse')) + '</a>' +
        '</div>';
      return;
    }

    var html = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var title = isAr ? (it.titleAr || it.title) : (it.title || it.titleAr);
      var sub = isAr ? (it.subtitleAr || it.subtitle) : (it.subtitle || it.subtitleAr);
      var typeLabel = t('types.' + it.type, t('types.package'));
      var lineTotal = Math.round(it.unitPriceSar * it.qty * 100) / 100;

      html +=
        '<div class="cart-item" data-cart-row="' + esc(it.id) + '">' +
          '<div class="cart-item-icon"><i class="fas ' + typeIconClass(it.type) + '" aria-hidden="true"></i></div>' +
          '<div class="cart-item-body">' +
            '<div class="cart-item-top">' +
              '<span class="cart-item-type">' + esc(typeLabel) + '</span>' +
              '<button type="button" class="cart-item-remove" data-cart-remove="' + esc(it.id) + '" aria-label="' + esc(t('remove')) + '">' +
                '<i class="fas fa-trash-can" aria-hidden="true"></i>' +
              '</button>' +
            '</div>' +
            '<div class="cart-item-title">' + esc(title) + '</div>' +
            (sub ? '<div class="cart-item-sub">' + esc(sub) + '</div>' : '') +
            '<div class="cart-item-meta">' +
              '<span class="cart-item-unit">' + esc(money(it.unitPriceSar)) + ' ' + esc(t('each')) + '</span>' +
            '</div>' +
            '<div class="cart-item-bottom">' +
              '<div class="cart-qty-ctrl">' +
                '<button type="button" class="cart-qty-btn" data-cart-dec="' + esc(it.id) + '" aria-label="' + esc(t('decrease')) + '">&minus;</button>' +
                '<span class="cart-qty-val">' + esc(it.qty) + '</span>' +
                '<button type="button" class="cart-qty-btn" data-cart-inc="' + esc(it.id) + '" aria-label="' + esc(t('increase')) + '">+</button>' +
              '</div>' +
              '<strong class="cart-item-line">' + esc(money(lineTotal)) + '</strong>' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    listEl.innerHTML = html;
  }

  /* Delegated clicks inside #cart-items-list */
  function bindDrawerDelegation() {
    var listEl = document.getElementById('cart-items-list');
    if (!listEl || listEl.getAttribute('data-cart-delegated') === '1') return;
    listEl.setAttribute('data-cart-delegated', '1');
    listEl.addEventListener('click', function (e) {
      var target = e.target.closest('[data-cart-inc], [data-cart-dec], [data-cart-remove]');
      if (!target) return;
      if (target.hasAttribute('data-cart-inc')) {
        updateQty(target.getAttribute('data-cart-inc'), 1);
      } else if (target.hasAttribute('data-cart-dec')) {
        updateQty(target.getAttribute('data-cart-dec'), -1);
      } else if (target.hasAttribute('data-cart-remove')) {
        removeItem(target.getAttribute('data-cart-remove'));
      }
    });
  }

  /* ---------- Drawer toggle (overrides core.js safely) ---------- */
  function toggleCart(forceState) {
    var cartDrawer = document.getElementById('cart-sidebar');
    var sidebarDrawer = document.getElementById('sidebar-menu');
    var overlay = document.getElementById('page-overlay');
    var hamburger = document.getElementById('hamburger');
    var cartBtn = document.getElementById('cart-icon');
    if (!cartDrawer) return;

    var isOpen = cartDrawer.classList.contains('active');
    var shouldOpen = typeof forceState === 'boolean' ? forceState : !isOpen;

    if (shouldOpen) {
      if (sidebarDrawer && sidebarDrawer.classList.contains('active')) {
        sidebarDrawer.classList.remove('active');
        sidebarDrawer.setAttribute('aria-hidden', 'true');
        if (hamburger) hamburger.setAttribute('aria-expanded', 'false');
      }
      render();
      bindDrawerDelegation();
      cartDrawer.classList.add('active');
      cartDrawer.setAttribute('aria-hidden', 'false');
      if (cartBtn) cartBtn.setAttribute('aria-expanded', 'true');
      if (overlay) overlay.classList.add('active');
      document.body.classList.add('cart-open');
    } else {
      cartDrawer.classList.remove('active');
      cartDrawer.setAttribute('aria-hidden', 'true');
      if (cartBtn) cartBtn.setAttribute('aria-expanded', 'false');
      var navStillOpen = sidebarDrawer && sidebarDrawer.classList.contains('active');
      if (overlay && !navStillOpen) overlay.classList.remove('active');
      document.body.classList.remove('cart-open');
    }
  }

  /* ---------- Smart Storefront "Add to Cart" Injector ---------- */
  function inferTypeFromPath() {
    var p = window.location.pathname.toLowerCase();
    if (p.indexOf('umrah') !== -1) return 'umrah';
    if (p.indexOf('offer') !== -1) return 'offer';
    if (p.indexOf('hotel') !== -1) return 'hotel';
    if (p.indexOf('flight') !== -1) return 'flight';
    if (p.indexOf('visa') !== -1) return 'visa';
    return 'package';
  }

  function extractQueryFromHref(href) {
    try {
      var u = new URL(href, window.location.origin);
      return {
        cartId: (u.searchParams.get('cartId') || u.searchParams.get('packageId') || u.searchParams.get('id') || '').trim(),
        collection: (u.searchParams.get('collection') || 'products').trim()
      };
    } catch (_) {
      return { cartId: '', collection: 'products' };
    }
  }

  function findCardContainer(el) {
    return el.closest(
      '.umrah-card, .offer-card, .pkg-card, .package-card, .hotel-card, .flight-card, .product-card, .card-base, .card, article, .pricing-card'
    ) || el.parentElement;
  }

  function findSarPriceInCard(card) {
    if (!card) return NaN;
    var priority = card.querySelector('.umrah-price, .offer-price, .flight-price, .hotel-price, .pkg-price, .price-value, [data-price-sar]');
    if (priority) {
      var attr = priority.getAttribute('data-price-sar');
      var p1 = parseSarAmount(attr || priority.textContent);
      if (isFinite(p1) && p1 > 0) return p1;
    }
    var txt = card.textContent || '';
    var matches = txt.match(/(?:SAR|ر\.س)\s*[0-9\u0660-\u0669][0-9,\u0660-\u0669]*(?:\.[0-9\u0660-\u0669]{1,2})?|[0-9\u0660-\u0669][0-9,\u0660-\u0669]*(?:\.[0-9\u0660-\u0669]{1,2})?\s*(?:SAR|ر\.س)/gi);
    if (matches && matches.length) {
      return parseSarAmount(matches[0]);
    }
    return NaN;
  }

  function extractTitleFromCard(card, fallback) {
    if (!card) return fallback || 'Travel Package';
    var h = card.querySelector('h1, h2, h3, h4, h5, .umrah-title, .offer-title, .pkg-title, .hotel-name, .product-title');
    if (h && h.textContent.trim()) return h.textContent.trim().slice(0, 120);
    return fallback || 'Travel Package';
  }

  function createAddCartBtn(getItemFn, extraClass) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'danah-add-cart-btn' + (extraClass ? ' ' + extraClass : '');
    btn.setAttribute('data-cart-btn-label', 'addToCart');
    btn.innerHTML = '<i class="fas fa-cart-plus" aria-hidden="true"></i> <span>' + esc(t('addToCart')) + '</span>';

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var item = getItemFn();
      if (item && addItem(item)) {
        btn.classList.add('is-added');
        var span = btn.querySelector('span');
        if (span) span.textContent = t('added');
        setTimeout(function () {
          btn.classList.remove('is-added');
          if (span) span.textContent = t('addToCart');
        }, 1500);
      }
    });
    return btn;
  }

  function refreshInjectedButtonLabels() {
    var btns = document.querySelectorAll('.danah-add-cart-btn:not(.is-added) span');
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = t('addToCart');
    }
  }

  function scanDeclarative() {
    var els = document.querySelectorAll('[data-add-to-cart]:not([data-danah-cart-bound="1"])');
    for (var i = 0; i < els.length; i++) {
      (function (el) {
        el.setAttribute('data-danah-cart-bound', '1');
        el.addEventListener('click', function (e) {
          e.preventDefault();
          try {
            var raw = el.getAttribute('data-add-to-cart');
            if (raw && raw.trim().charAt(0) === '{') {
              addItem(JSON.parse(raw));
              return;
            }
          } catch (_) {}
          addItem({
            id: el.getAttribute('data-cart-id') || '',
            cartId: el.getAttribute('data-cart-id') || '',
            collection: el.getAttribute('data-cart-collection') || 'products',
            type: el.getAttribute('data-cart-type') || inferTypeFromPath(),
            title: el.getAttribute('data-cart-title') || 'Travel Package',
            titleAr: el.getAttribute('data-cart-title-ar') || el.getAttribute('data-cart-title') || '',
            unitPriceSar: el.getAttribute('data-cart-price') || '',
            qty: parseInt(el.getAttribute('data-cart-qty') || '1', 10) || 1,
            url: el.getAttribute('data-cart-url') || window.location.pathname
          });
        });
      })(els[i]);
    }
  }

  function scanCheckoutLinks() {
    var p = window.location.pathname.toLowerCase();
    if (p.indexOf('/checkout') === 0 || p.indexOf('/admin') === 0 || p.indexOf('/dashboard') === 0) return;

    var links = document.querySelectorAll('a[href*="/checkout/?cartId="]:not([data-danah-cart-bound="1"]), a[href*="/checkout/?packageId="]:not([data-danah-cart-bound="1"])');
    for (var i = 0; i < links.length; i++) {
      (function (link) {
        link.setAttribute('data-danah-cart-bound', '1');
        if (link.id === 'pkg-checkout') return; // handled by scanPackageDetails

        var card = findCardContainer(link);
        if (!card || card.querySelector('.danah-add-cart-btn')) return;

        var price = findSarPriceInCard(card);
        if (!isFinite(price) || price <= 0) return;

        var q = extractQueryFromHref(link.getAttribute('href'));
        if (!q.cartId) return;

        var itemType = inferTypeFromPath();
        var btn = createAddCartBtn(function () {
          var livePrice = findSarPriceInCard(card);
          var title = extractTitleFromCard(card, 'Travel Package');
          return {
            id: q.cartId,
            cartId: q.cartId,
            collection: q.collection || 'products',
            type: itemType,
            title: title,
            titleAr: title,
            unitPriceSar: isFinite(livePrice) && livePrice > 0 ? livePrice : price,
            qty: 1,
            url: link.getAttribute('href')
          };
        });
        link.insertAdjacentElement('afterend', btn);
      })(links[i]);
    }
  }

  function scanPackageDetails() {
    var checkoutBtn = document.getElementById('pkg-checkout');
    if (!checkoutBtn || checkoutBtn.getAttribute('data-danah-cart-bound') === '1') return;
    checkoutBtn.setAttribute('data-danah-cart-bound', '1');

    function resolveDetailsItem() {
      var sp = new URLSearchParams(window.location.search);
      var href = checkoutBtn.getAttribute('href') || '';
      var q = extractQueryFromHref(href);
      var id = q.cartId || sp.get('cartId') || sp.get('packageId') || sp.get('id') || '';
      var col = q.collection || sp.get('collection') || 'products';
      var titleEl = document.getElementById('pkg-title');
      var title = titleEl ? titleEl.textContent.trim() : 'Travel Package';

      var paxEl = document.getElementById('pkg-pax') || document.querySelector('select[id*="pax"], select[id*="qty"], #passenger-qty');
      var pax = paxEl ? (parseInt(paxEl.value, 10) || 1) : 1;

      var unitEl = document.getElementById('pkg-unit') || document.getElementById('pkg-price') || document.querySelector('.pkg-price');
      var unit = unitEl ? parseSarAmount(unitEl.textContent) : NaN;
      if (!isFinite(unit) || unit <= 0) {
        var totalEl = document.getElementById('pkg-total') || document.getElementById('pkg-estimate');
        var tot = totalEl ? parseSarAmount(totalEl.textContent) : NaN;
        if (isFinite(tot) && tot > 0) unit = Math.round((tot / pax) * 100) / 100;
      }
      if (!isFinite(unit) || unit <= 0) {
        var root = checkoutBtn.closest('section, main, .card-base, .container-xl') || document.body;
        unit = findSarPriceInCard(root);
      }
      if (!isFinite(unit) || unit <= 0) return null;

      return {
        id: id || ('pkg-' + slugId(title)),
        cartId: id,
        collection: col,
        type: 'package',
        title: title,
        titleAr: title,
        unitPriceSar: unit,
        qty: Math.min(MAX_ITEM_QTY, Math.max(1, pax)),
        url: window.location.pathname + window.location.search
      };
    }

    var btn = createAddCartBtn(resolveDetailsItem, 'danah-add-cart-lg');
    checkoutBtn.insertAdjacentElement('afterend', btn);
  }

  function scanFlightButtons() {
    var btns = document.querySelectorAll('.book-flight-btn:not([data-danah-cart-bound="1"])');
    for (var i = 0; i < btns.length; i++) {
      (function (bookBtn) {
        bookBtn.setAttribute('data-danah-cart-bound', '1');
        var card = findCardContainer(bookBtn);
        if (!card || card.querySelector('.danah-add-cart-btn')) return;

        var priceEl = card.querySelector('.flight-price');
        if (!priceEl) return;
        var rawTxt = priceEl.textContent || '';
        var price = parseSarAmount(rawTxt);
        if (!isFinite(price) || price <= 0) return;
        if (FOREIGN_CURRENCY_RE.test(rawTxt) && !/\bSAR\b|ر\.س/i.test(rawTxt)) return;

        var idx = bookBtn.getAttribute('data-index') || String(i);
        var addBtn = createAddCartBtn(function () {
          var routeEl = card.querySelector('.flight-route, h3, h4, strong');
          var title = routeEl && routeEl.textContent.trim()
            ? routeEl.textContent.trim().slice(0, 100)
            : 'Flight Fare #' + (parseInt(idx, 10) + 1);
          return {
            id: 'flight-' + slugId(title) + '-' + Math.round(price),
            cartId: '',
            collection: 'flights',
            type: 'flight',
            title: title,
            titleAr: title,
            unitPriceSar: price,
            qty: 1,
            url: '/flights/'
          };
        }, 'w-100 mt-2');
        bookBtn.insertAdjacentElement('afterend', addBtn);
      })(btns[i]);
    }
  }

  function scanCatalogCardsWithDetails() {
    var p = window.location.pathname.toLowerCase();
    if (p.indexOf('/packages_pricing') === -1 && p.indexOf('/product_room') === -1 && p.indexOf('/hotels') === -1 && p.indexOf('/umrah') === -1 && p.indexOf('/offers') === -1) return;

    var links = document.querySelectorAll('a[href*="/package_details/"]:not([data-danah-cart-bound="1"])');
    for (var i = 0; i < links.length; i++) {
      (function (link) {
        link.setAttribute('data-danah-cart-bound', '1');
        var card = findCardContainer(link);
        if (!card || card.querySelector('.danah-add-cart-btn')) return;

        var price = findSarPriceInCard(card);
        if (!isFinite(price) || price <= 0) return;

        var q = extractQueryFromHref(link.getAttribute('href'));
        if (!q.cartId) return;

        var itemType = inferTypeFromPath();
        var btn = createAddCartBtn(function () {
          var title = extractTitleFromCard(card, 'Travel Package');
          return {
            id: q.cartId,
            cartId: q.cartId,
            collection: q.collection || 'products',
            type: itemType,
            title: title,
            titleAr: title,
            unitPriceSar: price,
            qty: 1,
            url: link.getAttribute('href')
          };
        }, 'mt-2');
        link.insertAdjacentElement('afterend', btn);
      })(links[i]);
    }
  }

  var scanScheduled = false;
  function scan() {
    scanScheduled = false;
    scanDeclarative();
    scanPackageDetails();
    scanCheckoutLinks();
    scanFlightButtons();
    scanCatalogCardsWithDetails();
  }

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    setTimeout(scan, 120);
  }

  /* ---------- Expose public API ---------- */
  window.DanahCart = {
    STORAGE_KEY: STORAGE_KEY,
    getItems: getItems,
    getCount: getCount,
    getTotalSar: getTotalSar,
    addItem: addItem,
    updateQty: updateQty,
    removeItem: removeItem,
    removeByCartId: removeByCartId,
    clear: clear,
    render: render,
    toggle: toggleCart,
    goToCheckout: goToCheckout,
    scan: scan,
    t: t,
    money: money,
    parseSarAmount: parseSarAmount
  };
  window.toggleCart = toggleCart;

  /* ---------- Boot ---------- */
  function init() {
    render();
    bindDrawerDelegation();
    scan();

    var overlay = document.getElementById('page-overlay');
    if (overlay && overlay.getAttribute('data-cart-overlay-bound') !== '1') {
      overlay.setAttribute('data-cart-overlay-bound', '1');
      overlay.addEventListener('click', function () {
        var cartDrawer = document.getElementById('cart-sidebar');
        if (cartDrawer && cartDrawer.classList.contains('active')) {
          toggleCart(false);
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var cartDrawer = document.getElementById('cart-sidebar');
        if (cartDrawer && cartDrawer.classList.contains('active')) {
          toggleCart(false);
        }
      }
    });

    window.addEventListener('danah-lang-change', function () {
      render();
      refreshInjectedButtonLabels();
    });

    window.addEventListener('danah-ready', scheduleScan);

    window.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY) {
        render();
        emitUpdate(readStore());
      }
    });

    if (typeof MutationObserver === 'function' && document.body) {
      var obs = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var tNode = mutations[i].target;
          if (tNode && (tNode.id === 'cart-items-list' || tNode.id === 'danah-cart-toast')) continue;
          if (mutations[i].addedNodes && mutations[i].addedNodes.length > 0) {
            scheduleScan();
            break;
          }
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();