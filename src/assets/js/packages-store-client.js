/* ============================================================
   FRONTEND MINISTORE HYDRATION & ADMIN CRUD (REAL-TIME ENABLED)
   Path: ./src/assets/js/packages-store-client.js
============================================================ */
import { collection, query, where, onSnapshot, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', () => {
    // Wait for the Firebase bridge to mount completely
    window.addEventListener('danah-ready', async (e) => {
        const grid = document.getElementById('dynamic-packages-grid');
        const adminPanel = document.getElementById('admin-crud-controls');
        const db = window.DanahFirebase.db;

        if (!grid) return;

        // ---------------------------------------------------------
        // 1. RBAC ADMIN VERIFICATION
        // ---------------------------------------------------------
        if (e.detail.user) {
            const role = await window.DanahAPI.getUserRole(e.detail.user.uid);
            if (role === 'admin') {
                if (adminPanel) adminPanel.style.display = 'block';
            }
        }

        // ---------------------------------------------------------
        // 2. REAL-TIME TELEMETRY LISTENER
        // ---------------------------------------------------------
        try {
            const q = query(collection(db, "products"), where("status", "==", "active"));
            console.log("[📡 LINK ESTABLISHED]: Listening to live inventory...");

            onSnapshot(q, (snapshot) => {
                if (snapshot.empty) {
                    grid.innerHTML = '<div class="col-12 text-center p-5 card-base" style="border: 1px dashed var(--border);"><i class="fas fa-box-open fa-2x text-muted mb-3"></i><h5 style="color: var(--text-h);">No packages available</h5></div>';
                    return;
                }

                let html = '';
                snapshot.forEach(doc => {
                    const pkg = { id: doc.id, ...doc.data() };
                    const rawPrice = pkg.pricing?.total_SAR || 0;
                    const title = pkg.title || 'Curated Package';
                    const desc = pkg.description || '';
                    const image = pkg.media?.thumbnail || 'https://picsum.photos/600/400';

                    html += `
                        <div class="col-md-6 col-lg-4">
                            <div class="card-base h-100 d-flex flex-column" style="padding: 0; overflow: hidden; cursor: pointer; transition: transform 0.2s;" 
                                 onclick="window.location.href='/product_room.html?id=${pkg.id}'">
                                <div style="position: relative;">
                                    <img src="${image}" alt="${title}" style="width:100%; height:220px; object-fit:cover;">
                                </div>
                                <div class="p-4 d-flex flex-column flex-grow-1">
                                    <h5 style="color: var(--text-h); font-weight: 800; font-family: var(--ff-head); margin-bottom: 8px;">${title}</h5>
                                    <p style="color: var(--text-muted); font-size: 0.85rem; flex-grow: 1; line-height: 1.6;">${desc}</p>
                                    <div class="d-flex justify-content-between align-items-center mt-3 pt-3" style="border-top: 1px solid var(--border);">
                                        <div>
                                            <div style="font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600;">Total Price</div>
                                            <div style="font-weight: 800; color: var(--blue); font-size: 1.1rem;">SAR ${parseFloat(rawPrice).toLocaleString()}</div>
                                        </div>
                                        <button class="btn-outline" style="padding: 6px 14px; font-size: 0.8rem;">View Details <i class="fas fa-arrow-right ms-1"></i></button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `;
                });
                grid.innerHTML = html;
            });
        } catch (error) {
            console.error("[MiniStore Engine Error]", error);
            grid.innerHTML = '<div class="col-12 text-center text-danger p-4">Failed to synchronize catalog.</div>';
        }

        // ---------------------------------------------------------
        // 3. ADMIN CRUD MODAL HANDLER (The Missing Brain)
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

                // Lock UI during transaction
                const originalText = btnSave.innerHTML;
                btnSave.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Committing...';
                btnSave.disabled = true;

                try {
                    console.log("[⬆️ PUSHING]: Committing new package to database...");
                    
                    // Commit to Firestore using our synchronized schema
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

                    // Hide Bootstrap Modal gracefully
                    const modalEl = document.getElementById('crudPackageModal');
                    const modalInstance = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);
                    modalInstance.hide();

                    // Flush Form
                    document.getElementById('form-crud-package').reset();

                    // Alert Admin
                    if (window.showToast) window.showToast('success', 'Database Updated', 'Package Created Successfully!');
                    else alert('Package Created Successfully!');

                } catch (error) {
                    console.error('[CRUD Error]', error);
                    if (window.showToast) window.showToast('error', 'System Failure', 'Failed to write to database.');
                } finally {
                    // Unlock UI
                    btnSave.innerHTML = originalText;
                    btnSave.disabled = false;
                }
            });
        }
    });
});