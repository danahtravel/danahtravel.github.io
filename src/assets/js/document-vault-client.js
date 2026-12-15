/* ============================================================
   DANAH TRAVEL — DOCUMENT VAULT (Traveler Portal)
   Path: ./src/assets/js/document-vault-client.js
   ------------------------------------------------------------------
   Uploads land in Cloud Storage under
     secure_vault/credentials/{uid}/{file}
   and the metadata is written to the `visa_submissions` collection
   with the exact field names that /admin/visa_vault_admin/ reads
   (travelerName, passportNo, nationality, visaType, expiryDate,
   status, createdAt) so the two screens stay 1:1.
   ============================================================ */
(function () {
    'use strict';

    var EXPIRING_DAYS = 30;
    var MAX_BYTES = 10 * 1024 * 1024;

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

    var alertEl = $('vault-alert');
    var listEl = $('vault-list');
    var formEl = $('vault-form');

    var state = { user: null, db: null, storage: null, docs: [] };

    function showAlert(text, kind) {
        if (!alertEl) return;
        alertEl.textContent = text;
        alertEl.className = 'form-msg mb-4 ' + (kind === 'ok' ? 'ok' : 'bad');
        alertEl.style.display = 'block';
    }
    function hideAlert() { if (alertEl) alertEl.style.display = 'none'; }

    /* ---------- Firebase plumbing ---------- */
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

    /* ---------- Dates ---------- */
    function toDate(value) {
        if (!value) return null;
        if (typeof value.toDate === 'function') {
            try { return value.toDate(); } catch (_) { return null; }
        }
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

    function daysLeft(date) {
        if (!date) return null;
        return Math.ceil((date.getTime() - Date.now()) / 86400000);
    }

    function expiryTone(days) {
        if (days === null) return 'gray';
        if (days < 0) return 'danger';
        if (days <= EXPIRING_DAYS) return 'warn';
        return 'good';
    }

    function expiryLabel(days) {
        if (days === null) return T('vault.expiry.none', 'No expiry recorded');
        if (days < 0) {
            return T('vault.expiry.expired', 'Expired') + ' (' + Math.abs(days) + ' ' + T('vault.daysShort', 'd') + ')';
        }
        if (days === 0) return T('vault.expiry.today', 'Expires today');
        return days + ' ' + T('vault.daysShort', 'd') + ' ' + T('vault.expiry.remaining', 'remaining');
    }

    function docTypeLabel(doc) {
        var raw = String(doc.visaType || doc.documentType || '').toLowerCase();
        if (raw === 'passport' || raw.indexOf('passport') !== -1) return T('vault.typePassport', 'Passport');
        if (raw === 'national_id' || raw.indexOf('national') !== -1 || raw.indexOf('iqama') !== -1) {
            return T('vault.typeNationalId', 'National ID / Iqama');
        }
        if (raw.indexOf('visa') !== -1) return T('vault.typeVisa', 'Visa document');
        return doc.visaType || doc.documentType || T('vault.typeOther', 'Document');
    }

    function statusTone(status) {
        var s = String(status || 'pending').toLowerCase();
        if (s === 'approved') return { tone: 'good', key: 'vault.status.approved', fb: 'Approved' };
        if (s === 'rejected') return { tone: 'danger', key: 'vault.status.rejected', fb: 'Rejected' };
        return { tone: 'warn', key: 'vault.status.pending', fb: 'Pending review' };
    }

    /* ---------- Rendering ---------- */
    function renderList() {
        if (!listEl) return;

        if (!state.docs.length) {
            listEl.innerHTML =
                '<div class="glass-card p-5 text-center" style="background:var(--bg-1);border:1px dashed var(--border);border-radius:20px;">' +
                  '<i class="fas fa-folder-open mb-3" style="font-size:2rem;color:var(--text-muted);opacity:.6;" aria-hidden="true"></i>' +
                  '<h3 class="h6 fw-bold" style="color:var(--text-h);">' + esc(T('vault.empty.title', 'No documents on file')) + '</h3>' +
                  '<p class="mb-0" style="color:var(--text-muted);font-size:.85rem;">' +
                    esc(T('vault.empty.desc', 'Upload your passport or Iqama to speed up visa processing.')) +
                  '</p>' +
                '</div>';
            return;
        }

        listEl.innerHTML = state.docs.map(function (doc) {
            var expiry = toDate(doc.expiryDate || doc.expiresAt || doc.validUntil);
            var days = daysLeft(expiry);
            var tone = expiryTone(days);
            var st = statusTone(doc.status);
            var cardClass = 'doc-card' + (days !== null && days < 0 ? ' is-expired' : (days !== null && days <= EXPIRING_DAYS ? ' is-expiring' : ''));

            var link = doc.documentUrl || doc.url || '';
            var linkHtml = link
                ? '<a href="' + esc(link) + '" target="_blank" rel="noopener" class="btn-outline" style="padding:4px 12px;font-size:.72rem;">' +
                    '<i class="fas fa-eye me-1" aria-hidden="true"></i>' + esc(T('vault.open', 'Open')) + '</a>'
                : '';

            return '' +
                '<article class="' + cardClass + '">' +
                  '<div class="d-flex flex-wrap justify-content-between gap-3">' +
                    '<div style="min-width:200px;">' +
                      '<div class="d-flex align-items-center gap-2 mb-1">' +
                        '<i class="fas ' + (String(doc.visaType || '').toLowerCase().indexOf('passport') !== -1 ? 'fa-passport' : 'fa-id-card') +
                          '" style="color:var(--blue);" aria-hidden="true"></i>' +
                        '<strong style="color:var(--text-h);font-size:.92rem;">' + esc(docTypeLabel(doc)) + '</strong>' +
                      '</div>' +
                      '<div style="font-size:.82rem;color:var(--text-muted);">' +
                        '<span data-i18n="vault.nameLabel">Traveler name</span>: ' + esc(doc.travelerName || doc.fullName || '—') +
                      '</div>' +
                      '<div style="font-size:.82rem;color:var(--text-muted);">' +
                        '<span data-i18n="vault.numberLabel">Document number</span>: ' +
                        '<strong style="color:var(--text-h);">' + esc(doc.passportNo || doc.documentNo || '—') + '</strong>' +
                      '</div>' +
                      '<div style="font-size:.82rem;color:var(--text-muted);">' +
                        esc(doc.nationality || doc.country || '—') + ' · ' +
                        '<span data-i18n="vault.expiryLabel">Expiry date</span>: ' + esc(fmtDate(expiry)) +
                      '</div>' +
                    '</div>' +
                    '<div class="d-flex flex-column align-items-end gap-2">' +
                      '<span class="doc-pill ' + st.tone + '">' + esc(T(st.key, st.fb)) + '</span>' +
                      '<span class="doc-pill ' + tone + '"><i class="fas fa-clock" aria-hidden="true"></i> ' +
                        esc(expiryLabel(days)) + '</span>' +
                      (linkHtml ? '<div>' + linkHtml + '</div>' : '') +
                    '</div>' +
                  '</div>' +
                '</article>';
        }).join('');
    }

    function renderAlert() {
        var expiring = state.docs.filter(function (doc) {
            var days = daysLeft(toDate(doc.expiryDate || doc.expiresAt || doc.validUntil));
            return days !== null && days <= EXPIRING_DAYS;
        });
        if (!expiring.length) return;

        var expired = expiring.filter(function (doc) {
            var days = daysLeft(toDate(doc.expiryDate || doc.expiresAt || doc.validUntil));
            return days !== null && days < 0;
        }).length;

        var text = expired
            ? T('vault.alert.expired', 'You have documents that have expired. Please upload a renewed copy.')
            : T('vault.alert.expiring', 'Some documents expire within 30 days. Renew them before your next trip.');
        showAlert(text, 'bad');
    }

    /* ---------- Load ---------- */
    async function loadDocuments() {
        if (!state.user || !state.db) return;

        var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
        try {
            var snap = await mod.getDocs(
                mod.query(mod.collection(state.db, 'visa_submissions'), mod.where('uid', '==', state.user.uid))
            );
            var docs = [];
            snap.forEach(function (d) { docs.push(Object.assign({ id: d.id }, d.data())); });
            docs.sort(function (a, b) {
                var ta = toDate(a.createdAt) ? toDate(a.createdAt).getTime() : 0;
                var tb = toDate(b.createdAt) ? toDate(b.createdAt).getTime() : 0;
                return tb - ta;
            });
            state.docs = docs;
            renderList();
            renderAlert();
        } catch (error) {
            console.error('[Vault] load failed:', error);
            if (listEl) {
                listEl.innerHTML = '<div class="form-msg bad">' +
                    esc(T('vault.err.load', 'We could not load your documents right now. Please try again shortly.')) +
                    '</div>';
            }
        }
    }

    /* ---------- Upload ---------- */
    async function handleSubmit(event) {
        event.preventDefault();
        hideAlert();

        if (!state.user) return;

        var type = $('vault-type').value;
        var name = $('vault-name').value.trim();
        var number = $('vault-number').value.trim();
        var nationality = $('vault-nationality').value.trim();
        var expiry = $('vault-expiry').value;
        var file = $('vault-file').files[0];
        var submitBtn = $('vault-submit');
        var progressWrap = $('vault-progress-wrap');
        var progressBar = $('vault-progress');

        var fail = function (key, fallback) {
            showAlert(T(key, fallback), 'bad');
            if (submitBtn) { submitBtn.disabled = false; submitBtn.removeAttribute('aria-busy'); }
            if (progressWrap) progressWrap.style.display = 'none';
        };

        if (!type || !name || !number || !nationality || !expiry || !file) {
            return fail('vault.err.required', 'Please complete every field and choose a file.');
        }
        if (file.size > MAX_BYTES) {
            return fail('vault.err.size', 'That file is larger than 10 MB. Please choose a smaller scan.');
        }
        var okType = /^(application\/pdf|image\/)/.test(file.type || '');
        if (!okType) {
            return fail('vault.err.type', 'Only PDF, JPG or PNG files are accepted.');
        }

        if (submitBtn) { submitBtn.disabled = true; submitBtn.setAttribute('aria-busy', 'true'); }
        if (progressWrap) progressWrap.style.display = 'block';
        if (progressBar) progressBar.style.width = '0%';

        try {
            var storageMod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js');
            var safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            var storagePath = 'secure_vault/credentials/' + state.user.uid + '/' + Date.now() + '_' + safeName;
            var storageRef = storageMod.ref(state.storage, storagePath);

            var downloadUrl = await new Promise(function (resolve, reject) {
                var task = storageMod.uploadBytesResumable(storageRef, file, { contentType: file.type });
                task.on('state_changed',
                    function (snap) {
                        var pct = (snap.bytesTransferred / snap.totalBytes) * 100;
                        if (progressBar) progressBar.style.width = pct.toFixed(0) + '%';
                    },
                    reject,
                    async function () {
                        try { resolve(await storageMod.getDownloadURL(task.snapshot.ref)); }
                        catch (err) { reject(err); }
                    }
                );
            });

            var mod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js');
            await mod.addDoc(mod.collection(state.db, 'visa_submissions'), {
                uid: state.user.uid,
                travelerName: name,
                passportNo: number,
                nationality: nationality,
                visaType: type,
                documentType: type,
                expiryDate: expiry,
                status: 'pending',
                documentUrl: downloadUrl,
                storagePath: storagePath,
                fileName: file.name,
                submittedBy: state.user.email || '',
                source: 'traveler_portal',
                createdAt: mod.serverTimestamp(),
                updatedAt: mod.serverTimestamp()
            });

            formEl.reset();
            showAlert(T('vault.success', 'Document uploaded. Our visa team will review it shortly.'), 'ok');
            await loadDocuments();
        } catch (error) {
            console.error('[Vault] upload failed:', error);
            var denied = error && (error.code === 'permission-denied' || String(error.message || '').indexOf('permission') !== -1);
            showAlert(
                denied
                    ? T('vault.err.denied', 'Your account does not have permission to save this document yet. Please contact support.')
                    : T('vault.err.upload', 'The upload did not complete. Please check your connection and try again.'),
                'bad'
            );
        } finally {
            if (submitBtn) { submitBtn.disabled = false; submitBtn.removeAttribute('aria-busy'); }
            if (progressWrap) setTimeout(function () { progressWrap.style.display = 'none'; }, 800);
        }
    }

    /* ---------- Wiring ---------- */
    if (formEl) formEl.addEventListener('submit', handleSubmit);

    var refreshBtn = $('vault-refresh');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', function () {
            hideAlert();
            loadDocuments();
        });
    }

    window.addEventListener('danah-lang-change', function () {
        renderList();
        renderAlert();
    });

    /* ---------- Boot ---------- */
    (async function boot() {
        var user = null;
        try { user = await currentUserOnce(8000); } catch (_) {}

        if (!user) {
            window.location.replace('/login/?redirect=' + encodeURIComponent('/document_vault/'));
            return;
        }

        state.user = user;
        var bridge = await waitForBridge(8000);
        state.db = bridge && bridge.db;
        try {
            var storageMod = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js');
            state.storage = (bridge && bridge.storage) || storageMod.getStorage();
        } catch (_) {
            state.storage = bridge && bridge.storage;
        }

        if (!state.db || !state.storage) {
            if (listEl) {
                listEl.innerHTML = '<div class="form-msg bad">' +
                    esc(T('vault.err.services', 'The vault is temporarily unavailable. Please refresh the page.')) +
                    '</div>';
            }
            return;
        }

        // Pre-fill the traveler name from the profile, once.
        try {
            var prof = await window.DanahAPI.getUserProfile(user.uid);
            if (prof && $('vault-name') && !$('vault-name').value) {
                $('vault-name').value = prof.fullName || prof.displayName || '';
            }
        } catch (_) {}

        await loadDocuments();
    })();
})();
