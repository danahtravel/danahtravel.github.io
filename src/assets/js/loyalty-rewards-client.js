/* ============================================================
   DANAH TRAVEL — DANAH REWARDS (Traveler Portal)
   Path: ./src/assets/js/loyalty-rewards-client.js
   ------------------------------------------------------------------
   Reads:
     • users/{uid}.danahpoints          → balance (string in Firestore)
     • rewards_transactions (uid match) → earned / redeemed history
   Writes:
     • rewards_transactions { type:'REDEEM', status:'REQUESTED' }

   Redemption is recorded as a REQUEST. The balance is settled by the
   concierge in /admin/reward_admin/ — the Firestore rules explicitly
   forbid a traveler from mutating their own `danahpoints` field, so
   decrementing it here would silently fail (or worse, double-spend).
   ============================================================ */
(function () {
    'use strict';

    // Tier ladder — must stay aligned with dash.tier.* copy.
    var TIERS = [
        { id: 'explorer', min: 0, key: 'loyalty.tier.explorer', fallback: 'Explorer' },
        { id: 'gold', min: 5000, key: 'loyalty.tier.gold', fallback: 'Gold' },
        { id: 'platinum', min: 15000, key: 'loyalty.tier.platinum', fallback: 'Platinum' }
    ];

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

    var alertEl = $('loyalty-alert');
    var historyEl = $('loyalty-history');

    var state = { user: null, db: null, balance: 0, tx: [], busy: false };

    function showAlert(text, kind) {
        if (!alertEl) return;
        alertEl.textContent = text;
        alertEl.className = 'form-msg mb-4 ' + (kind === 'ok' ? 'ok' : 'bad');
        alertEl.style.display = 'block';
    }
    function hideAlert() { if (alertEl) alertEl.style.display = 'none'; }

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

    function tierFor(points) {
        var current = TIERS[0];
        var next = null;
        for (var i = 0; i < TIERS.length; i++) {
            if (points >= TIERS[i].min) {
                current = TIERS[i];
                next = TIERS[i + 1] || null;
            }
        }
        return { current: current, next: next };
    }

    function renderBalance() {
        var pts = state.balance;
        if ($('loyalty-balance')) $('loyalty-balance').textContent = pts.toLocaleString('en-US');

        var tier = tierFor(pts);
        if ($('loyalty-tier-name')) $('loyalty-tier-name').textContent = T(tier.current.key, tier.current.fallback);
        if ($('loyalty-tier-current')) $('loyalty-tier-current').textContent = T(tier.current.key, tier.current.fallback);

        var pct = 100;
        var note = '';

        if (tier.next) {
            if ($('loyalty-tier-next')) $('loyalty-tier-next').textContent = T(tier.next.key, tier.next.fallback);
            var span = tier.next.min - tier.current.min;
            var gained = pts - tier.current.min;
            pct = span > 0 ? Math.max(0, Math.min(100, Math.round((gained / span) * 100))) : 100;
            var need = Math.max(0, tier.next.min - pts);
            note = T('loyalty.needMore', 'You need')
                + ' ' + need.toLocaleString('en-US') + ' '
                + T('loyalty.points', 'Danah Points') + ' '
                + T('loyalty.toReach', 'to reach')
                + ' ' + T(tier.next.key, tier.next.fallback) + '.';
        } else {
            if ($('loyalty-tier-next')) $('loyalty-tier-next').textContent = T('loyalty.tier.max', 'Top tier');
            note = T('loyalty.maxTier', 'You have reached our highest tier. Thank you for travelling with Danah.');
        }

        if ($('loyalty-progress')) $('loyalty-progress').style.width = pct + '%';
        if ($('loyalty-progress-wrap')) $('loyalty-progress-wrap').setAttribute('aria-valuenow', String(pct));
        if ($('loyalty-next-note')) $('loyalty-next-note').textContent = note;

        var earned = 0;
        var redeemed = 0;
        state.tx.forEach(function (tx) {
            var value = parseInt(tx.points, 10);
            if (isNaN(value)) return;
            if (String(tx.type || '').toUpperCase() === 'REDEEM') redeemed += value;
            else earned += value;
        });

        if ($('loyalty-stat-earned')) $('loyalty-stat-earned').textContent = earned.toLocaleString('en-US');
        if ($('loyalty-stat-redeemed')) $('loyalty-stat-redeemed').textContent = redeemed.toLocaleString('en-US');
        if ($('loyalty-stat-tx')) $('loyalty-stat-tx').textContent = String(state.tx.length);

        // Disable vouchers the traveler cannot afford yet.
        Array.prototype.forEach.call(document.querySelectorAll('.redeem-btn'), function (btn) {
            var cost = parseInt(btn.dataset.cost, 10) || 0;
            var affordable = state.balance >= cost;
            btn.disabled = !affordable || state.busy;
            btn.style.opacity = affordable ? '1' : '.55';
            btn.title = affordable ? '' : T('loyalty.insufficient', 'Not enough points yet');
        });
    }

    function renderHistory() {
        if (!historyEl) return;

        if (!state.tx.length) {
            historyEl.innerHTML =
                '<div class="text-center py-4">' +
                  '<i class="fas fa-receipt mb-2" style="font-size:1.6rem;color:var(--text-muted);opacity:.6;" aria-hidden="true"></i>' +
                  '<p class="mb-0" style="color:var(--text-muted);font-size:.85rem;">' +
                    esc(T('loyalty.noHistory', 'No points activity yet. Your first booking starts the ledger.')) +
                  '</p>' +
                '</div>';
            return;
        }

        historyEl.innerHTML = state.tx.map(function (tx) {
            var type = String(tx.type || 'EARN').toUpperCase();
            var isRedeem = type === 'REDEEM';
            var value = parseInt(tx.points, 10);
            if (isNaN(value)) value = 0;
            var when = fmtDate(toDate(tx.timestamp || tx.createdAt));
            var note = tx.description || tx.source || (isRedeem
                ? T('loyalty.tx.redeem', 'Voucher redemption')
                : T('loyalty.tx.earn', 'Points earned'));
            var pending = isRedeem && String(tx.status || '').toUpperCase() === 'REQUESTED';

            return '' +
                '<div class="tx-row">' +
                  '<div class="d-flex align-items-center gap-3" style="min-width:0;">' +
                    '<div class="tx-badge ' + (isRedeem ? 'redeem' : 'earn') + '">' +
                      '<i class="fas ' + (isRedeem ? 'fa-gift' : 'fa-plane') + '" aria-hidden="true"></i>' +
                    '</div>' +
                    '<div style="min-width:0;">' +
                      '<div style="font-size:.86rem;font-weight:700;color:var(--text-h);" class="text-truncate">' + esc(note) + '</div>' +
                      '<div style="font-size:.74rem;color:var(--text-muted);">' + esc(when) +
                        (pending ? ' · <span style="color:var(--amber);font-weight:700;">' + esc(T('loyalty.tx.requested', 'Awaiting issue')) + '</span>' : '') +
                      '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="tx-points ' + (isRedeem ? 'redeem' : 'earn') + '" style="white-space:nowrap;">' +
                    (isRedeem ? '−' : '+') + value.toLocaleString('en-US') +
                  '</div>' +
                '</div>';
        }).join('');
    }

    function render() {
        renderBalance();
        renderHistory();
    }

    async function load() {
        if (!state.db || !state.user) return;
        hideAlert();

        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');

        try {
            var userSnap = await mod.getDoc(mod.doc(state.db, 'users', state.user.uid));
            if (userSnap.exists()) {
                var data = userSnap.data() || {};
                state.balance = parseInt(data.danahpoints, 10);
                if (isNaN(state.balance)) state.balance = parseInt(data.danahPoints, 10);
                if (isNaN(state.balance)) state.balance = 0;
            }
        } catch (error) {
            console.warn('[Rewards] profile read failed:', error && error.message);
        }

        try {
            var snap = await mod.getDocs(
                mod.query(mod.collection(state.db, 'rewards_transactions'), mod.where('uid', '==', state.user.uid))
            );
            var tx = [];
            snap.forEach(function (d) { tx.push(Object.assign({ id: d.id }, d.data())); });
            tx.sort(function (a, b) {
                var ta = toDate(a.timestamp || a.createdAt);
                var tb = toDate(b.timestamp || b.createdAt);
                return (tb ? tb.getTime() : 0) - (ta ? ta.getTime() : 0);
            });
            state.tx = tx;
        } catch (error) {
            console.error('[Rewards] ledger read failed:', error);
            showAlert(T('loyalty.err.load', 'We could not load your points activity. Please try again shortly.'), 'bad');
        }

        render();
    }

    /* ---------- Redemption ---------- */
    async function redeem(btn) {
        if (state.busy) return;
        hideAlert();

        var voucher = btn.dataset.voucher;
        var cost = parseInt(btn.dataset.cost, 10) || 0;
        if (!voucher || !cost) return;

        if (state.balance < cost) {
            showAlert(T('loyalty.insufficient', 'Not enough points yet'), 'bad');
            return;
        }

        var labels = {
            flight_discount: T('loyalty.v1.title', '10% Flight Discount'),
            lounge_access: T('loyalty.v2.title', 'Airport Lounge Access'),
            hotel_upgrade: T('loyalty.v3.title', 'Free Hotel Upgrade')
        };

        var confirmText = T('loyalty.confirm',
            'Redeem this voucher for {points} points? Our team will issue it and deduct the points from your balance.')
            .replace('{points}', cost.toLocaleString('en-US'));
        if (!window.confirm(confirmText)) return;

        state.busy = true;
        renderBalance();

        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            await mod.addDoc(mod.collection(state.db, 'rewards_transactions'), {
                uid: state.user.uid,
                type: 'REDEEM',
                points: cost,
                source: 'voucher_request',
                voucherId: voucher,
                description: labels[voucher] || voucher,
                status: 'REQUESTED',
                userEmail: state.user.email || '',
                timestamp: mod.serverTimestamp()
            });

            showAlert(T('loyalty.success',
                'Redemption requested. Our team will issue your voucher and update your balance shortly.'), 'ok');
            await load();
        } catch (error) {
            console.error('[Rewards] redemption failed:', error);
            showAlert(T('loyalty.err.redeem', 'We could not record the redemption. Please contact support.'), 'bad');
        } finally {
            state.busy = false;
            renderBalance();
        }
    }

    /* ---------- Wiring ---------- */
    Array.prototype.forEach.call(document.querySelectorAll('.redeem-btn'), function (btn) {
        btn.addEventListener('click', function () { redeem(btn); });
    });

    var refreshBtn = $('loyalty-refresh');
    if (refreshBtn) refreshBtn.addEventListener('click', load);

    window.addEventListener('danah-lang-change', function () { render(); });

    /* ---------- Boot ---------- */
    (async function boot() {
        var user = null;
        try { user = await currentUserOnce(8000); } catch (_) {}

        if (!user) {
            window.location.replace('/login/?redirect=' + encodeURIComponent('/loyalty_rewards/'));
            return;
        }

        state.user = user;
        var bridge = await waitForBridge(8000);
        state.db = bridge && bridge.db;

        if (!state.db) {
            if (historyEl) {
                historyEl.innerHTML = '<div class="form-msg bad">' +
                    esc(T('loyalty.err.services', 'Rewards are temporarily unavailable. Please refresh the page.')) +
                    '</div>';
            }
            return;
        }

        await load();
    })();
})();
