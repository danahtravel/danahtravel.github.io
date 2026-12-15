/* ============================================================
   DANAH TRAVEL — SHARED VISITOR AUTH CONTROLLER
   ------------------------------------------------------------------
   One controller for three visitor routes:
     • /login/            → #loginForm      (email/password + Google)
     • /register/         → #registerForm   (creates users/{uid})
     • /reset_password/   → #resetForm      (password reset email)

   Requires (loaded by base.njk, in this order):
     /assets/js/firebase-init.js  → window.DanahAuth / window.DanahAPI
     /assets/js/core.js           → window.danahT (i18n lookup)

   Security notes:
     • ?redirect= is accepted ONLY as a same-origin absolute path
       ("/x", never "//host", never "/\host"). Anything else falls back.
     • No Firestore write happens before Firebase Auth succeeds.
   ============================================================ */
(function () {
    'use strict';

    /* ---------- i18n + DOM helpers ---------- */
    function T(key, fallback) {
        if (typeof window.danahT === 'function') {
            return window.danahT(key, fallback);
        }
        return (fallback !== undefined) ? fallback : key;
    }

    function $(id) {
        return document.getElementById(id);
    }

    function showMsg(el, text, kind) {
        if (!el) return;
        el.textContent = text;
        el.className = 'form-msg ' + (kind === 'ok' ? 'ok' : 'bad');
        el.style.display = 'block';
    }

    function hideMsg(el) {
        if (el) el.style.display = 'none';
    }

    /* ---------- Firebase bridge readiness ---------- */
    function waitForBridge(timeoutMs) {
        var limit = typeof timeoutMs === 'number' ? timeoutMs : 8000;
        return new Promise(function (resolve, reject) {
            var startedAt = Date.now();
            (function poll() {
                if (window.DanahAuth && window.DanahAPI) return resolve();
                if (Date.now() - startedAt > limit) return reject(new Error('bridge_unavailable'));
                setTimeout(poll, 60);
            })();
        });
    }

    /* ---------- Safe internal redirect ---------- */
    function safeRedirectTarget(fallback) {
        var fb = fallback || '/dashboard/';
        var raw = '';
        try {
            raw = new URLSearchParams(window.location.search).get('redirect') || '';
        } catch (_) {
            return fb;
        }
        if (!raw) return fb;
        // Must be an absolute path on this origin: "/something"
        if (raw.charAt(0) !== '/') return fb;
        // Protocol-relative ("//evil.com") and backslash tricks ("/\evil.com")
        if (raw.charAt(1) === '/') return fb;
        if (raw.indexOf('\\') !== -1) return fb;
        // Control characters never belong in a path
        if (/[\u0000-\u001f\u007f]/.test(raw)) return fb;
        try {
            var resolved = new URL(raw, window.location.origin);
            if (resolved.origin !== window.location.origin) return fb;
            return resolved.pathname + resolved.search + resolved.hash;
        } catch (_) {
            return fb;
        }
    }

    /* ---------- Firebase error → localized message ---------- */
    var ERROR_KEYS = {
        'auth/invalid-email': 'auth.err.invalidEmail',
        'auth/missing-email': 'auth.err.required',
        'auth/user-disabled': 'auth.err.userDisabled',
        'auth/user-not-found': 'auth.err.userNotFound',
        'auth/wrong-password': 'auth.err.invalidCredentials',
        'auth/invalid-credential': 'auth.err.invalidCredentials',
        'auth/invalid-login-credentials': 'auth.err.invalidCredentials',
        'auth/too-many-requests': 'auth.err.tooMany',
        'auth/network-request-failed': 'auth.err.network',
        'auth/email-already-in-use': 'auth.err.emailInUse',
        'auth/weak-password': 'auth.err.weakPassword',
        'auth/operation-not-allowed': 'auth.err.operationNotAllowed',
        'auth/unauthorized-domain': 'auth.err.unauthorizedDomain',
        'auth/popup-closed-by-user': 'auth.err.popupClosed',
        'auth/popup-blocked': 'auth.err.popupBlocked',
        'auth/cancelled-popup-request': 'auth.err.popupClosed',
        'auth/account-exists-with-different-credential': 'auth.err.differentCredential'
    };

    function friendly(error) {
        var code = (error && error.code) || '';
        var key = ERROR_KEYS[code] || 'auth.err.generic';
        if (error && error.message === 'bridge_unavailable') {
            return T('auth.err.services', 'Authentication service is unavailable. Please refresh the page and try again.');
        }
        if (error && error.message === 'phone_invalid') {
            return T('auth.err.invalidPhone', 'Please enter a valid phone number.');
        }
        if (error && error.message === 'name_required') {
            return T('auth.err.nameRequired', 'Please enter your full name.');
        }
        if (error && error.message === 'password_mismatch') {
            return T('auth.err.passwordMismatch', 'Passwords do not match.');
        }
        if (error && error.message === 'password_short') {
            return T('auth.err.passwordShort', 'Password must be at least 6 characters long.');
        }
        return T(key, 'Something went wrong. Please try again.');
    }

    /* ---------- Button busy state ---------- */
    function busy(btn, labelKey, fallback) {
        if (!btn) return;
        if (!btn.dataset.idleHtml) btn.dataset.idleHtml = btn.innerHTML;
        btn.disabled = true;
        btn.setAttribute('aria-busy', 'true');
        btn.innerHTML = '<i class="fas fa-spinner fa-spin me-2" aria-hidden="true"></i>' +
            T(labelKey, fallback);
    }

    function idle(btn) {
        if (!btn) return;
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        if (btn.dataset.idleHtml) btn.innerHTML = btn.dataset.idleHtml;
    }

    /* ---------- Post-login routing (admin claim first) ---------- */
    async function routeAfterAuth(user, fallback) {
        if (user) {
            try {
                var token = await user.getIdTokenResult(true);
                if (token && token.claims && token.claims.admin === true) {
                    window.location.replace('/admin/');
                    return;
                }
            } catch (_) { /* non-fatal: fall through to the visitor route */ }
        }
        window.location.replace(safeRedirectTarget(fallback));
    }

    /* ---------- Google sign-in (shared by /login/ and /register/) ---------- */
    function wireGoogle(button, opts) {
        if (!button) return;
        button.addEventListener('click', async function (event) {
            event.preventDefault();
            var msgEl = $(opts.msgId);
            hideMsg(msgEl);
            busy(button, 'auth.msg.googleConnecting', 'Connecting to Google…');
            try {
                await waitForBridge();
                var credential = await window.DanahAuth.googleLogin();
                var user = credential && credential.user;

                if (opts.ensureProfile && user) {
                    try {
                        var existing = await window.DanahAPI.getUserProfile(user.uid);
                        if (!existing) {
                            // First Google sign-in: provision a traveler profile.
                            await window.DanahAPI.updateUserProfileDB(user.uid, {
                                fullName: user.displayName || '',
                                email: user.email || '',
                                phone: '',
                                preferredLanguage: opts.preferredLanguage || 'en',
                                role: 'customer'
                            });
                        }
                        // Existing profiles are left untouched so privileged
                        // roles (admin / hr / employee) are never rewritten.
                    } catch (profileError) {
                        console.warn('[Auth] Google profile merge skipped:', profileError);
                    }
                }

                await routeAfterAuth(user, opts.fallback || '/dashboard/');
            } catch (error) {
                idle(button);
                showMsg(msgEl, friendly(error), 'bad');
            }
        });
    }

    /* ============================================================
       1. LOGIN  (/login/)
       ============================================================ */
    (function initLogin() {
        var form = $('loginForm');
        if (!form) return;

        var msgEl = $('auth-msg') || $('login-msg');
        var emailEl = $('loginEmail');
        var passEl = $('loginPassword');
        var submitBtn = form.querySelector('button[type="submit"]');

        // Password reveal
        var toggle = $('togglePassword');
        if (toggle && passEl) {
            toggle.addEventListener('click', function () {
                var hidden = passEl.getAttribute('type') === 'password';
                passEl.setAttribute('type', hidden ? 'text' : 'password');
                var icon = toggle.querySelector('i');
                if (icon) {
                    icon.classList.toggle('fa-eye', hidden);
                    icon.classList.toggle('fa-eye-slash', !hidden);
                }
            });
        }

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            hideMsg(msgEl);

            var email = emailEl ? emailEl.value.trim() : '';
            var password = passEl ? passEl.value : '';

            if (!email || !password) {
                showMsg(msgEl, T('auth.err.required', 'Please enter your email and password.'), 'bad');
                return;
            }

            busy(submitBtn, 'auth.msg.signingIn', 'Signing in…');
            try {
                await waitForBridge();
                var credential = await window.DanahAuth.login(email, password);
                await routeAfterAuth(credential && credential.user, '/dashboard/');
            } catch (error) {
                idle(submitBtn);
                showMsg(msgEl, friendly(error), 'bad');
            }
        });

        wireGoogle($('googleLoginBtn'), { msgId: 'auth-msg', fallback: '/dashboard/' });
    })();

    /* ============================================================
       2. REGISTER  (/register/)
       ============================================================ */
    (function initRegister() {
        var form = $('registerForm');
        if (!form) return;

        var msgEl = $('auth-msg') || $('register-msg');
        var nameEl = $('registerName');
        var emailEl = $('registerEmail');
        var phoneEl = $('registerPhone');
        var langEl = $('registerLanguage');
        var passEl = $('registerPassword');
        var confirmEl = $('registerConfirm');
        var submitBtn = form.querySelector('button[type="submit"]');

        // Default the preferred language to whatever the visitor is reading now
        if (langEl && !langEl.dataset.touched) {
            var savedLang = '';
            try { savedLang = localStorage.getItem('danah-lang') || ''; } catch (_) {}
            langEl.value = savedLang === 'ar' ? 'ar' : 'en';
        }

        // Password reveal (single or multiple buttons)
        Array.prototype.forEach.call(form.querySelectorAll('.toggle-password'), function (button) {
            button.addEventListener('click', function () {
                var input = $(button.getAttribute('data-target'));
                if (!input) return;
                var hidden = input.getAttribute('type') === 'password';
                input.setAttribute('type', hidden ? 'text' : 'password');
                var icon = button.querySelector('i');
                if (icon) {
                    icon.classList.toggle('fa-eye', hidden);
                    icon.classList.toggle('fa-eye-slash', !hidden);
                }
            });
        });

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            hideMsg(msgEl);

            var fullName = nameEl ? nameEl.value.trim() : '';
            var email = emailEl ? emailEl.value.trim() : '';
            var phone = phoneEl ? phoneEl.value.trim() : '';
            var preferredLanguage = langEl && langEl.value === 'ar' ? 'ar' : 'en';
            var password = passEl ? passEl.value : '';
            var confirm = confirmEl ? confirmEl.value : '';

            if (fullName.length < 2) {
                showMsg(msgEl, friendly(new Error('name_required')), 'bad');
                return;
            }
            if (!email || !password || !phone) {
                showMsg(msgEl, T('auth.err.requiredAll', 'Please complete every required field.'), 'bad');
                return;
            }
            if (!/^\+?[0-9\s\-()]{7,20}$/.test(phone)) {
                showMsg(msgEl, friendly(new Error('phone_invalid')), 'bad');
                return;
            }
            if (password.length < 6) {
                showMsg(msgEl, friendly(new Error('password_short')), 'bad');
                return;
            }
            if (password !== confirm) {
                showMsg(msgEl, friendly(new Error('password_mismatch')), 'bad');
                return;
            }

            busy(submitBtn, 'auth.msg.creating', 'Creating your account…');
            try {
                await waitForBridge();

                var credential = await window.DanahAuth.signup(email, password);
                var user = credential && credential.user;
                if (!user) throw new Error('signup_failed');

                // Reflect the traveller's name on the Firebase Auth record
                try {
                    var authModule = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
                    await authModule.updateProfile(user, { displayName: fullName });
                } catch (profileError) {
                    console.warn('[Auth] displayName update skipped:', profileError);
                }

                // Create/merge the Firestore traveler profile
                var firestoreModule = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
                await window.DanahAPI.updateUserProfileDB(user.uid, {
                    fullName: fullName,
                    displayName: fullName,
                    email: email,
                    phone: phone,
                    preferredLanguage: preferredLanguage,
                    role: 'customer',
                    lastLogin: firestoreModule.serverTimestamp()
                });

                await routeAfterAuth(user, '/dashboard/');
            } catch (error) {
                idle(submitBtn);
                console.error('[Auth] Registration failed:', error);
                showMsg(msgEl, friendly(error), 'bad');
            }
        });

        wireGoogle($('googleRegisterBtn'), {
            msgId: 'auth-msg',
            fallback: '/dashboard/',
            ensureProfile: true,
            preferredLanguage: langEl && langEl.value === 'ar' ? 'ar' : 'en'
        });
    })();

    /* ============================================================
       3. PASSWORD RESET  (/reset_password/)
       ============================================================ */
    (function initReset() {
        var form = $('resetForm');
        if (!form) return;

        var msgEl = $('auth-msg') || $('reset-msg');
        var emailEl = $('resetEmail');
        var submitBtn = form.querySelector('button[type="submit"]');
        var successPanel = $('reset-success');
        var successEmail = $('reset-success-email');

        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            hideMsg(msgEl);

            var email = emailEl ? emailEl.value.trim() : '';
            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                showMsg(msgEl, T('auth.err.invalidEmail', 'Please enter a valid email address.'), 'bad');
                return;
            }

            busy(submitBtn, 'auth.msg.sending', 'Sending reset link…');
            try {
                await waitForBridge();

                var authModule = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
                var auth = (window.DanahFirebase && window.DanahFirebase.auth)
                    ? window.DanahFirebase.auth
                    : authModule.getAuth();

                await authModule.sendPasswordResetEmail(auth, email);

                if (successEmail) successEmail.textContent = email;
                if (successPanel) {
                    successPanel.style.display = 'block';
                    successPanel.setAttribute('role', 'status');
                }
                form.style.display = 'none';
            } catch (error) {
                idle(submitBtn);
                showMsg(msgEl, friendly(error), 'bad');
            }
        });
    })();
})();
