(function () {
    'use strict';

    /* ============================================================
       SECURE CHECKOUT CONTROLLER (Firestore & N-Genius Synced)
    ============================================================ */

    const ui = {
        title: document.getElementById('summary-pkg-title'),
        route: document.getElementById('summary-pkg-route'),
        price: document.getElementById('summary-pkg-price'),
        subtotal: document.getElementById('summary-subtotal'),
        tax: document.getElementById('summary-tax'),
        total: document.getElementById('summary-total'),
        btnProcess: document.getElementById('btn-process-payment'),
        btnText: document.getElementById('btn-text'),
        msgBox: document.getElementById('checkout-msg')
    };

    let currentUser = null;
    let activeCartId = null;

    // 1. Boot Sequence
    window.addEventListener('danah-ready', (e) => {
        const user = e.detail.user;
        if (!user) {
            window.location.replace('/login.html?redirect=' + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        currentUser = user;
        
        // Extract Cart ID from URL (e.g., /payment_gateway?cartId=inv_12345)
        const urlParams = new URLSearchParams(window.location.search);
        activeCartId = urlParams.get('cartId');

        if (!activeCartId) {
            window.location.replace('/packages_pricing/'); // Eject if no cart
            return;
        }

        hydrateOrderFromFirestore(activeCartId);
        bindPaymentEngine();
    });

    // 2. The Source of Truth (Firestore Fetch)
    async function hydrateOrderFromFirestore(cartId) {
        try {
            const { doc, getDoc } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js");
            const db = window.DanahFirebase.db;

            const docRef = doc(db, "inventory", cartId);
            const docSnap = await getDoc(docRef);

            if (!docSnap.exists() || docSnap.data().status !== 'active') {
                throw new Error("This package is no longer available.");
            }

            const cartData = docSnap.data();

            // Formatters
            const formatSAR = (amt) => `SAR ${parseFloat(amt).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
            
            // Hydrate UI securely from DB
            ui.title.textContent = cartData.type === 'package' ? 'Premium Travel Package' : 'Flight Booking';
            ui.route.textContent = `${cartData.route.origin} to ${cartData.route.destination}`;
            
            ui.price.textContent = formatSAR(cartData.pricing.baseFare_SAR);
            ui.subtotal.textContent = formatSAR(cartData.pricing.baseFare_SAR);
            ui.tax.textContent = formatSAR(cartData.pricing.tax_SAR);
            ui.total.textContent = formatSAR(cartData.pricing.total_SAR);

        } catch (error) {
            console.error("Cart Validation Failed:", error);
            ui.msgBox.textContent = error.message;
            ui.msgBox.style.display = 'block';
            ui.btnProcess.disabled = true;
        }
    }

    // 3. Payment Execution
    function bindPaymentEngine() {
        ui.btnProcess.addEventListener('click', async (e) => {
            e.preventDefault();
            
            // Lock UI
            ui.btnProcess.disabled = true;
            ui.btnText.innerHTML = 'Connecting to Bank... <i class="fas fa-spinner fa-spin ms-2"></i>';
            ui.msgBox.style.display = 'none';

            try {
                // Get Auth Token for Backend Request
                const idToken = await window.DanahFirebase.auth.currentUser.getIdToken();

                // Call YOUR Firebase Cloud Function (which calls N-Genius)
                const response = await fetch('/api/payments/create-order', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${idToken}`
                    },
                    body: JSON.stringify({ 
                        cartId: activeCartId,
                        uid: currentUser.uid
                    })
                });

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(result.error || "Gateway connection failed.");
                }

                // --- Log the successful payment initiation ---
                if (window.logActivity) {
                    const route = ui.route ? ui.route.textContent : activeCartId;
                    await window.logActivity(currentUser.uid, `Payment initiated – ${route}`, 'fa-credit-card');
                }

                // Redirect to the Secure Hosted Payment Page
                window.location.href = result.paymentUrl;

            } catch (error) {
                console.error("Transaction Error:", error);
                ui.msgBox.innerHTML = `<i class="fas fa-exclamation-circle me-2"></i> ${error.message}`;
                ui.msgBox.style.display = 'block';
                
                // Unlock UI
                ui.btnProcess.disabled = false;
                ui.btnText.innerHTML = 'Pay & Confirm Booking';
            }
        });
    }
	
})();