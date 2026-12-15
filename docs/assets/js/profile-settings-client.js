/* ============================================================
   DANAH TRAVEL — PROFILE & SETTINGS (Traveler Portal)
   Path: ./src/assets/js/profile-settings-client.js
   ------------------------------------------------------------------
   Writes:
     • users/{uid}                 → fullName, phone, passport, preferredLanguage
     • users/{uid}/companions/{id} → saved co-travelers
   The Firestore rules forbid a traveler from touching `role`,
   `status`, `danahpoints` — this controller never sends them.
   ============================================================ */
(function () {
    'use strict';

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

    var alertEl = $('profile-alert');
    var compListEl = $('comp-list');
    var compForm = $('comp-form');

    var state = { user: null, db: null, profile: null, companions: [] };

    function showAlert(text, kind) {
        if (!alertEl) return;
        alertEl.textContent = text;
        alertEl.className = 'form-msg mb-4 ' + (kind === 'ok' ? 'ok' : 'bad');
        alertEl.style.display = 'block';
        setTimeout(function () {
            if (alertEl) alertEl.style.display = 'none';
        }, 6000);
    }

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

    /* ---------- Profile ---------- */
    function hydrateProfile() {
        var p = state.profile || {};
        if ($('pf-name')) $('pf-name').value = p.fullName || p.displayName || '';
        if ($('pf-email')) $('pf-email').value = state.user.email || p.email || '';
        if ($('pf-phone')) $('pf-phone').value = p.phone || '';
        if ($('pf-passport')) $('pf-passport').value = p.passport || p.passportNo || '';
        if ($('pf-language')) {
            var lang = p.preferredLanguage === 'ar' || p.preferredLanguage === 'en'
                ? p.preferredLanguage
                : activeLang();
            $('pf-language').value = lang;
        }
    }

    async function saveProfile(event) {
        event.preventDefault();
        if (!state.user || !state.db) return;

        var btn = $('pf-save');
        var name = $('pf-name') ? $('pf-name').value.trim() : '';
        var phone = $('pf-phone') ? $('pf-phone').value.trim() : '';
        var passport = $('pf-passport') ? $('pf-passport').value.trim() : '';
        var language = $('pf-language') ? $('pf-language').value : 'en';

        if (name.length < 2) {
            showAlert(T('auth.err.nameRequired', 'Please enter your full name.'), 'bad');
            return;
        }
        if (phone && !/^\+?[0-9\s\-()]{7,20}$/.test(phone)) {
            showAlert(T('auth.err.invalidPhone', 'Please enter a valid phone number.'), 'bad');
            return;
        }

        if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }

        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var userRef = mod.doc(state.db, 'users', state.user.uid);

            // Never include role / status / danahpoints — the rules reject it.
            var payload = {
                fullName: name,
                displayName: name,
                phone: phone,
                passport: passport,
                preferredLanguage: language === 'ar' ? 'ar' : 'en',
                updatedAt: mod.serverTimestamp()
            };

            var snap = await mod.getDoc(userRef);
            if (snap.exists()) {
                await mod.updateDoc(userRef, payload);
            } else {
                payload.email = state.user.email || '';
                await mod.setDoc(userRef, payload, { merge: true });
            }

            state.profile = Object.assign({}, state.profile, payload);

            // Mirror the display name on the auth record (best effort).
            try {
                var authMod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
                await authMod.updateProfile(state.user, { displayName: name });
            } catch (_) {}

            // Apply the chosen language immediately.
            if (typeof window.switchLang === 'function') window.switchLang(language === 'ar' ? 'ar' : 'en');

            showAlert(T('profile.saved', 'Your profile has been updated.'), 'ok');
        } catch (error) {
            console.error('[Profile] save failed:', error);
            var denied = error && (error.code === 'permission-denied');
            showAlert(
                denied
                    ? T('profile.err.denied', 'This change is not permitted for your account. Please contact support.')
                    : T('profile.err.save', 'We could not save your changes. Please try again.'),
                'bad'
            );
        } finally {
            if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
        }
    }

    /* ---------- Companions ---------- */
    function relationsLabel(value) {
        var map = {
            spouse: ['profile.relation.spouse', 'Spouse'],
            child: ['profile.relation.child', 'Child'],
            parent: ['profile.relation.parent', 'Parent'],
            sibling: ['profile.relation.sibling', 'Sibling'],
            friend: ['profile.relation.friend', 'Friend'],
            other: ['profile.relation.other', 'Other']
        };
        var entry = map[String(value || 'other').toLowerCase()] || map.other;
        return T(entry[0], entry[1]);
    }

    function renderCompanions() {
        if (!compListEl) return;

        if (!state.companions.length) {
            compListEl.innerHTML =
                '<div class="text-center py-4">' +
                  '<i class="fas fa-user-plus mb-2" style="font-size:1.5rem;color:var(--text-muted);opacity:.6;" aria-hidden="true"></i>' +
                  '<p class="mb-0" style="color:var(--text-muted);font-size:.82rem;">' +
                    esc(T('profile.companionsEmpty', 'No co-travelers saved yet.')) +
                  '</p>' +
                '</div>';
            return;
        }

        compListEl.innerHTML = state.companions.map(function (c) {
            var initial = String(c.name || '?').trim().charAt(0).toUpperCase() || '?';
            var sub = relationsLabel(c.relation);
            if (c.passport) sub += ' · ' + esc(c.passport);
            return '' +
                '<div class="comp-card">' +
                  '<div class="d-flex align-items-center gap-2" style="min-width:0;">' +
                    '<div class="comp-avatar">' + esc(initial) + '</div>' +
                    '<div style="min-width:0;">' +
                      '<div style="font-size:.86rem;font-weight:700;color:var(--text-h);" class="text-truncate">' + esc(c.name || '—') + '</div>' +
                      '<div style="font-size:.74rem;color:var(--text-muted);" class="text-truncate">' + sub + '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="d-flex gap-1">' +
                    '<button type="button" class="comp-action" data-edit="' + esc(c.id) + '" title="Edit" aria-label="Edit">' +
                      '<i class="fas fa-pen" aria-hidden="true"></i></button>' +
                    '<button type="button" class="comp-action danger" data-remove="' + esc(c.id) + '" title="Remove" aria-label="Remove">' +
                      '<i class="fas fa-trash" aria-hidden="true"></i></button>' +
                  '</div>' +
                '</div>';
        }).join('');
    }

    async function loadCompanions() {
        if (!state.db || !state.user) return;
        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        try {
            var snap = await mod.getDocs(mod.collection(state.db, 'users', state.user.uid, 'companions'));
            var list = [];
            snap.forEach(function (d) { list.push(Object.assign({ id: d.id }, d.data())); });
            list.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
            state.companions = list;
            renderCompanions();
        } catch (error) {
            console.error('[Profile] companions read failed:', error);
            if (compListEl) {
                compListEl.innerHTML = '<div class="form-msg bad" style="font-size:.8rem;">' +
                    esc(T('profile.err.companions', 'We could not load your co-travelers right now.')) + '</div>';
            }
        }
    }

    function openCompanionForm(companion) {
        if (!compForm) return;
        compForm.style.display = 'block';
        if ($('comp-id')) $('comp-id').value = companion ? companion.id : '';
        if ($('comp-name')) $('comp-name').value = companion ? (companion.name || '') : '';
        if ($('comp-relation')) $('comp-relation').value = companion ? String(companion.relation || 'other').toLowerCase() : 'spouse';
        if ($('comp-dob')) $('comp-dob').value = companion ? (companion.dob || '') : '';
        if ($('comp-passport')) $('comp-passport').value = companion ? (companion.passport || '') : '';
        if ($('comp-name')) try { $('comp-name').focus(); } catch (_) {}
    }

    function closeCompanionForm() {
        if (compForm) compForm.style.display = 'none';
        if (compForm) compForm.reset();
        if ($('comp-id')) $('comp-id').value = '';
    }

    async function saveCompanion(event) {
        event.preventDefault();
        if (!state.user || !state.db) return;

        var id = $('comp-id') ? $('comp-id').value : '';
        var name = $('comp-name') ? $('comp-name').value.trim() : '';
        if (name.length < 2) {
            showAlert(T('auth.err.nameRequired', 'Please enter your full name.'), 'bad');
            return;
        }

        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        var payload = {
            name: name,
            relation: $('comp-relation') ? $('comp-relation').value : 'other',
            dob: $('comp-dob') ? $('comp-dob').value : '',
            passport: $('comp-passport') ? $('comp-passport').value.trim() : '',
            updatedAt: mod.serverTimestamp()
        };

        try {
            var col = mod.collection(state.db, 'users', state.user.uid, 'companions');
            if (id) {
                await mod.updateDoc(mod.doc(col, id), payload);
            } else {
                payload.createdAt = mod.serverTimestamp();
                await mod.addDoc(col, payload);
            }
            closeCompanionForm();
            showAlert(T('profile.companionSaved', 'Co-traveler saved.'), 'ok');
            await loadCompanions();
        } catch (error) {
            console.error('[Profile] companion save failed:', error);
            showAlert(T('profile.err.companionSave', 'We could not save this co-traveler. Please try again.'), 'bad');
        }
    }

    async function removeCompanion(id) {
        if (!state.user || !state.db || !id) return;
        if (!window.confirm(T('profile.companionConfirmRemove', 'Remove this co-traveler?'))) return;

        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        try {
            await mod.deleteDoc(mod.doc(state.db, 'users', state.user.uid, 'companions', id));
            showAlert(T('profile.companionRemoved', 'Co-traveler removed.'), 'ok');
            await loadCompanions();
        } catch (error) {
            console.error('[Profile] companion delete failed:', error);
            showAlert(T('profile.err.companionDelete', 'We could not remove this co-traveler.'), 'bad');
        }
    }

    /* ---------- Password reset ---------- */
    async function sendReset() {
        if (!state.user) return;
        var btn = $('pf-reset');
        var note = $('pf-reset-note');
        if (btn) { btn.disabled = true; }

        try {
            var bridge = await waitForBridge(6000);
            var authMod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
            var auth = (bridge && bridge.auth) || authMod.getAuth();
            await authMod.sendPasswordResetEmail(auth, state.user.email);
            if (note) {
                note.textContent = T('profile.resetSent',
                    'Reset link sent. Check your inbox — it expires after one hour.');
                note.style.display = 'block';
                note.style.color = '#059669';
            }
        } catch (error) {
            console.error('[Profile] reset failed:', error);
            if (note) {
                note.textContent = T('profile.resetError', 'We could not send the reset link. Please try again later.');
                note.style.display = 'block';
                note.style.color = '#DC2626';
            }
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    /* ---------- Wiring ---------- */
    var profileForm = $('profile-form');
    if (profileForm) profileForm.addEventListener('submit', saveProfile);

    if (compForm) compForm.addEventListener('submit', saveCompanion);
    if ($('comp-add')) $('comp-add').addEventListener('click', function () { openCompanionForm(null); });
    if ($('comp-cancel')) $('comp-cancel').addEventListener('click', closeCompanionForm);

    if (compListEl) {
        compListEl.addEventListener('click', function (event) {
            var editBtn = event.target.closest('[data-edit]');
            if (editBtn) {
                var found = state.companions.filter(function (c) { return c.id === editBtn.dataset.edit; })[0];
                if (found) openCompanionForm(found);
                return;
            }
            var removeBtn = event.target.closest('[data-remove]');
            if (removeBtn) removeCompanion(removeBtn.dataset.remove);
        });
    }

    if ($('pf-reset')) $('pf-reset').addEventListener('click', sendReset);

    window.addEventListener('danah-lang-change', function () {
        renderCompanions();
        if ($('pf-language') && !$('pf-language').dataset.touched) {
            $('pf-language').value = activeLang();
        }
    });

    var langSelect = $('pf-language');
    if (langSelect) {
        langSelect.addEventListener('change', function () { langSelect.dataset.touched = '1'; });
    }

    /* ---------- Boot ---------- */
    (async function boot() {
        var user = null;
        try { user = await currentUserOnce(8000); } catch (_) {}

        if (!user) {
            window.location.replace('/login/?redirect=' + encodeURIComponent('/profile_settings/'));
            return;
        }

        state.user = user;
        var bridge = await waitForBridge(8000);
        state.db = bridge && bridge.db;

        if (!state.db) {
            showAlert(T('profile.err.services', 'Settings are temporarily unavailable. Please refresh the page.'), 'bad');
            return;
        }

        try {
            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            var snap = await mod.getDoc(mod.doc(state.db, 'users', user.uid));
            state.profile = snap.exists() ? (snap.data() || {}) : {};
        } catch (error) {
            console.warn('[Profile] profile read failed:', error && error.message);
            state.profile = {};
        }

        hydrateProfile();
        await loadCompanions();
    })();
})();
