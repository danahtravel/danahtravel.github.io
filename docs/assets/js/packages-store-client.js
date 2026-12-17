/* ============================================================
   FRONTEND MINISTORE HYDRATION & ADMIN CRUD (REAL-TIME ENABLED)
   Path: ./src/assets/js/packages-store-client.js
============================================================ */
import { collection, query, where, onSnapshot, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

function activeLang() {
    try {
        const stored = localStorage.getItem('danah-lang');
        if (stored === 'ar' || stored === 'en') return stored;
    } catch (_) {}
    return document.documentElement.getAttribute('lang') === 'ar' ? 'ar' : 'en';
}

function esc(val) {
    return String(val == null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function safeImg(url) {
    const s = String(url || '').trim();
    if (/^https?:\/\//i.test(s) || /^\/[^\/]/.test(s)) return s;
    return 'https://picsum.photos/600/400';
}

document.addEventListener('DOMContentLoaded', () => {
    // Wait for the Firebase bridge to mount completely
    window.addEventListener('danah-ready', async (e) => {
        const grid = document.getElementById('dynamic-packages-grid');
        const adminPanel = document.getElementById('admin-crud-controls');
        const db = window.DanahFirebase && window.DanahFirebase.db;

        if (!grid || !db) return;

        // ---------------------------------------------------------
        // 1. RBAC ADMIN VERIFICATION
        // ---------------------------------------------------------
        if (e.detail && e.detail.user && window.DanahAPI && typeof window.DanahAPI.getUserRole === 'function') {
            try {
                const role = await window.DanahAPI.getUserRole(e.detail.user.uid);
                if (role === 'admin' && adminPanel) {
                    adminPanel.style.display = 'block';
                }
            } catch (_) {}
        }

        // ---------------------------------------------------------
        // 2. REAL-TIME TELEMETRY LISTENER + CART INTEGRATION
        // ---------------------------------------------------------
        const pkgMap = new Map();
        let lastDocs = [];

        function renderPackages() {
            const isAr = activeLang() === 'ar';
            const labels = isAr ? {
                empty: '\u0644\u0627 \u062a\u0648\u062c\u062f \u0628\u0627\u0642\u0627\u062a \u0645\u062a\u0627\u062d\u0629 \u062d\u0627\u0644\u064a\u0627\u064b',
                totalLabel: '\u0627\u0644\u0633\u0639\u0631 \u0627\u0644\u0625\u062c\u0645\u0627\u0644\u064a',
                addToCart: '\u0623\u0636\u0641 \u0625\u0644\u0649 \u0627\u0644\u0633\u0644\u0629',
                added: '\u062a\u0645\u062a \u0627\u0644\u0625\u0636\u0627\u0641\u0629 \u2713',
                bookNow: '\u0627\u062d\u062c\u0632 \u0627\u0644\u0622\u0646',
                details: '\u0639\u0631\u0636 \u0627\u0644\u062a\u0641\u0627\u0635\u064a\u0644',
                onRequest: '\u062d\u0633\u0628 \u0627\u0644\u0637\u0644\u0628',
                fallbackTitle: '\u0628\u0627\u0642\u0629 \u0645\u062e\u062a\u0627\u0631\u0629'
            } : {
                empty: 'No packages available',
                totalLabel: 'Total Price',
                addToCart: 'Add to Cart',
                added: 'Added \u2713',
                bookNow: 'Book Now',
                details: 'View Details',
                onRequest: 'Price on request',
                fallbackTitle: 'Curated Package'
            };

            if (!lastDocs.length) {
                grid.innerHTML = `<div class="col-12 text-center p-5 card-base" style="border: 1px dashed var(--border);"><i class="fas fa-box-open fa-2x text-muted mb-3"></i><h5 style="color: var(--text-h);">${esc(labels.empty)}</h5></div>`;
                return;
            }

            let html = '';
            pkgMap.clear();

            lastDocs.forEach((pkg) => {
                const rawPrice = parseFloat(
                    (pkg.pricing && pkg.pricing.total_SAR != null)
                        ? pkg.pricing.total_SAR
                        : (pkg.price_SAR != null ? pkg.price_SAR : 0)
                );
                const validPrice = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice * 100) / 100 : 0;

                const titleEn = String(pkg.title || 'Curated Package').trim();
                const titleAr = String(pkg.titleAr || pkg.title_ar || titleEn).trim();
                const displayTitle = isAr ? titleAr : titleEn;

                const descEn = String(pkg.description || '').trim();
                const descAr = String(pkg.descriptionAr || pkg.description_ar || descEn).trim();
                const displayDesc = isAr ? descAr : descEn;

                const image = safeImg(pkg.media?.thumbnail || pkg.image || pkg.image_url);
                const detailsHref = `/product_room/?id=${encodeURIComponent(pkg.id)}`;
                const checkoutHref = `/checkout/?cartId=${encodeURIComponent(pkg.id)}&collection=products`;

                if (validPrice > 0) {
                    pkgMap.set(pkg.id, {
                        id: pkg.id,
                        cartId: pkg.id,
                        collection: 'products',
                        type: pkg.type || 'package',
                        title: titleEn,
                        titleAr: titleAr,
                        subtitle: descEn.slice(0, 90),
                        subtitleAr: descAr.slice(0, 90),
                        unitPriceSar: validPrice,
                        qty: 1,
                        url: detailsHref
                    });
                }

                html += `
                    <div class="col-md-6 col-lg-4">
                        <div class="card-base h-100 d-flex flex-column pkg-store-card" data-details-href="${esc(detailsHref)}" style="padding: 0; overflow: hidden; cursor: pointer; transition: transform 0.2s;">
                            <div style="position: relative;">
                                <img src="${esc(image)}" alt="${esc(displayTitle)}" style="width:100%; height:220px; object-fit:cover;">
                            </div>
                            <div class="p-4 d-flex flex-column flex-grow-1">
                                <h5 style="color: var(--text-h); font-weight: 800; font-family: var(--ff-head); margin-bottom: 8px;">${esc(displayTitle || labels.fallbackTitle)}</h5>
                                <p style="color: var(--text-muted); font-size: 0.85rem; flex-grow: 1; line-height: 1.6;">${esc(displayDesc)}</p>
                                <div class="mt-3 pt-3" style="border-top: 1px solid var(--border);">
                                    <div class="d-flex justify-content-between align-items-end mb-3">
                                        <div>
                                            <div style="font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600;">${esc(labels.totalLabel)}</div>
                                            <div style="font-weight: 800; color: var(--blue); font-size: 1.15rem;">${validPrice > 0 ? 'SAR ' + validPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(labels.onRequest)}</div>
                                        </div>
                                    </div>
                                    <div class="d-flex flex-wrap gap-2">
                                        ${validPrice > 0 ? `
                                        <button type="button" class="danah-add-cart-btn flex-grow-1" data-pkg-add-cart="${esc(pkg.id)}" data-danah-cart-bound="1" style="margin-inline-start:0; padding:8px 12px;">
                                            <i class="fas fa-cart-plus" aria-hidden="true"></i> <span>${esc(labels.addToCart)}</span>
                                        </button>
                                        <a href="${esc(checkoutHref)}" class="btn-blue flex-grow-1" data-danah-cart-bound="1" style="justify-content:center; padding:8px 12px; font-size:0.8rem; text-decoration:none;">
                                            ${esc(labels.bookNow)}
                                        </a>
                                        ` : ''}
                                        <a href="${esc(detailsHref)}" class="btn-outline w-100" style="justify-content:center; padding:7px 12px; font-size:0.8rem; text-decoration:none;">
                                            ${esc(labels.details)} <i class="fas fa-arrow-${isAr ? 'left' : 'right'} ms-1" aria-hidden="true"></i>
                                        </a>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            });
            grid.innerHTML = html;
        }

        if (!grid.getAttribute('data-store-delegated')) {
            grid.setAttribute('data-store-delegated', '1');
            grid.addEventListener('click', (ev) => {
                const addBtn = ev.target.closest('[data-pkg-add-cart]');
                if (addBtn) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    const id = addBtn.getAttribute('data-pkg-add-cart');
                    const item = pkgMap.get(id);
                    if (item && window.DanahCart && typeof window.DanahCart.addItem === 'function') {
                        if (window.DanahCart.addItem(item)) {
                            const span = addBtn.querySelector('span');
                            const isAr = activeLang() === 'ar';
                            addBtn.classList.add('is-added');
                            if (span) span.textContent = isAr ? '\u062a\u0645\u062a \u0627\u0644\u0625\u0636\u0627\u0641\u0629 \u2713' : 'Added \u2713';
                            setTimeout(() => {
                                addBtn.classList.remove('is-added');
                                if (span) span.textContent = activeLang() === 'ar'
                                    ? '\u0623\u0636\u0641 \u0625\u0644\u0649 \u0627\u0644\u0633\u0644\u0629'
                                    : 'Add to Cart';
                            }, 1500);
                        }
                    }
                    return;
                }

                if (ev.target.closest('a, button')) return;
                const card = ev.target.closest('.pkg-store-card[data-details-href]');
                if (card) {
                    window.location.href = card.getAttribute('data-details-href');
                }
            });
        }

        window.addEventListener('danah-lang-change', renderPackages);

        try {
            const q = query(collection(db, "products"), where("status", "==", "active"));
            console.log("[LINK ESTABLISHED]: Listening to live inventory...");

            onSnapshot(q, (snapshot) => {
                lastDocs = [];
                snapshot.forEach((docSnap) => {
                    lastDocs.push({ id: docSnap.id, ...docSnap.data() });
                });
                renderPackages();
            }, (err) => {
                console.error("[MiniStore Snapshot Error]", err);
                grid.innerHTML = '<div class="col-12 text-center text-danger p-4">Failed to synchronize catalog.</div>';
            });
        } catch (error) {
            console.error("[MiniStore Engine Error]", error);
            grid.innerHTML = '<div class="col-12 text-center text-danger p-4">Failed to synchronize catalog.</div>';
        }

        // ---------------------------------------------------------
        // 3. ADMIN CRUD MODAL HANDLER
        // ---------------------------------------------------------
        const btnSave = document.getElementById('btn-save-package');
        if (btnSave) {
            btnSave.addEventListener('click', async () => {
                const title = document.getElementById('crud-title-en').value;
                const price = parseFloat(document.getElementById('crud-price').value || 0);
                const desc = document.getElementById('crud-desc-en').value;

                if (!title || !price) {
                    if (window.showToast) window.showToast('warn', 'Validation Failed', 'Title and Price are required.');
                    else alert('Title and Price are required.');
                    return;
                }

                const originalText = btnSave.innerHTML;
                btnSave.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Committing...';
                btnSave.disabled = true;

                try {
                    await addDoc(collection(db, "products"), {
                        type: "package",
                        status: "active",
                        title: title,
                        tagline: title,
                        description: desc,
                        pricing: {
                            base_SAR: price,
                            tax_SAR: 0,
                            total_SAR: price
                        },
                        media: {
                            thumbnail: 'https://picsum.photos/600/400'
                        },
                        audit: {
                            createdAt: serverTimestamp(),
                            source: 'ministore_frontend_modal'
                        }
                    });

                    const modalEl = document.getElementById('crudPackageModal');
                    const modalInstance = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
                    modalInstance.hide();

                    document.getElementById('form-crud-package').reset();

                    if (window.showToast) window.showToast('success', 'Database Updated', 'Package Created Successfully!');
                    else alert('Package Created Successfully!');
                } catch (error) {
                    console.error('[CRUD Error]', error);
                    if (window.showToast) window.showToast('error', 'System Failure', 'Failed to write to database.');
                } finally {
                    btnSave.innerHTML = originalText;
                    btnSave.disabled = false;
                }
            });
        }
    });
});