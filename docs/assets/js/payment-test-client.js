/* ============================================================
   FRONTEND CHECKOUT LOGIC & INVOICE GENERATOR (MOYASAR)
   Path: ./src/assets/js/payment-test-client.js
============================================================ */

document.addEventListener('DOMContentLoaded', () => {
    const btnPay = document.getElementById('btn-pay');
    const errorBox = document.getElementById('checkout-error');
    const checkoutView = document.getElementById('checkout-view');
    
    // UI Math Variables
    const qtySelect = document.getElementById('passenger-qty');
    const summaryBase = document.getElementById('summary-base');
    const summaryTax = document.getElementById('summary-tax');
    const summaryTotal = document.getElementById('summary-total');

    let currentQty = 1;
    let activeUnitBase = 2662.17; // Forced to SAR for UI consistency
    let activeUnitTax = 0.00;
    
    let targetCartId = "prod_sri_001"; 
    let targetCollection = "products"; 

    // ---------------------------------------------------------
    // HYDRATION & UI UPDATES
    // ---------------------------------------------------------
    function updateMathUI() {
        const newTotal = activeUnitBase + activeUnitTax;

        if(summaryBase) summaryBase.textContent = `SAR ${activeUnitBase.toLocaleString('en-US', {minimumFractionDigits: 2})}`;
        if(summaryTax) summaryTax.textContent = `SAR ${activeUnitTax.toLocaleString('en-US', {minimumFractionDigits: 2})}`;
        if(summaryTotal) summaryTotal.textContent = `SAR ${newTotal.toLocaleString('en-US', {minimumFractionDigits: 2})}`;
    }

    function hydrateOrderSummary() {
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.has('cartId')) targetCartId = urlParams.get('cartId');
        if (urlParams.has('collection')) targetCollection = urlParams.get('collection');
        
        updateMathUI();
    }

    hydrateOrderSummary();

    // ---------------------------------------------------------
    // URL PARAMETER PARSING (Returning from Moyasar Gateway)
    // ---------------------------------------------------------
    const urlParams = new URLSearchParams(window.location.search);
    // ARCHITECTURE SHIFT: Moyasar uses 'id' instead of 'ref'
    const gatewayRef = urlParams.get('id') || urlParams.get('ref') || urlParams.get('reference');
    const gatewayStatus = urlParams.get('status');

    if (gatewayRef) {
        // Optional: Block rendering if Moyasar says it failed
        if (gatewayStatus === 'failed') {
            checkoutView.innerHTML = `<div class="invoice-box" style="text-align:center; padding: 40px;">
                <h2 style="color: #ef4444;">Payment Failed</h2>
                <p>Please try again or use a different card.</p>
                <button onclick="window.location.href='/payment_test.html'" class="btn-blue">Go Back</button>
            </div>`;
            return;
        }

        checkoutView.innerHTML = `
            <!-- The ID "print-area" forces the CSS print media query to render this specific block -->
            <div id="print-area" class="invoice-box" style="background: rgba(16, 185, 129, 0.04); border: 1px solid #10b981; border-radius: 12px; padding: 40px; text-align: center; max-width: 550px; margin: 0 auto;">
                
                <div style="margin-bottom: 24px;">
                    <h2 style="font-family: var(--ff-head); font-weight: 900; color: #0F172A; letter-spacing: 1px; margin-bottom: 4px;">DANAH TRAVEL</h2>
                    <p style="font-size: 0.8rem; color: #64748B; font-weight: 600; text-transform: uppercase;">Official E-Invoice & Confirmation</p>
                </div>
                
                <i class="fas fa-check-circle mb-3" style="font-size: 3rem; color: #10b981;"></i>
                <h4 style="color: var(--text-h); font-family: var(--ff-head);">Payment Verified</h4>
                <p style="color: var(--text-p); font-size: 0.95rem; margin-bottom: 24px;">Your secure transaction was processed successfully.</p>
                
                <div style="background: #ffffff; padding: 20px; border-radius: 8px; display: block; border: 1px dashed #cbd5e1; margin-bottom: 24px; text-align: left;">
                    <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px; margin-bottom: 10px;">
                        <strong style="color: #475569; font-size: 0.85rem;">Moyasar Reference:</strong>
                        <span style="font-family: monospace; color: var(--blue); font-size: 1.05rem; font-weight: 700;">${gatewayRef}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px; margin-bottom: 10px;">
                        <strong style="color: #475569; font-size: 0.85rem;">Transaction Date:</strong>
                        <span style="color: #0f172a; font-size: 0.9rem; font-weight: 600;">${new Date().toLocaleDateString('en-SA')}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <strong style="color: #475569; font-size: 0.85rem;">Status:</strong>
                        <span style="color: #10b981; font-size: 0.9rem; font-weight: 800;">${(gatewayStatus || 'CAPTURED').toUpperCase()}</span>
                    </div>
                </div>
                
                <button onclick="window.print()" class="btn-blue mt-4 w-100" style="border-radius: 8px; padding: 14px; font-weight: 700;">
                    <i class="fas fa-print me-2"></i> Print Official Invoice
                </button>
            </div>
        `;

        return; 
    }

    // ---------------------------------------------------------
    // CHECKOUT LOGIC (Going to Moyasar)
    // ---------------------------------------------------------
    const requireAuth = async () => {
        return new Promise(async (resolve, reject) => {
            try {
                const { getAuth, onAuthStateChanged } = await import('https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js');
                const auth = getAuth();

                const unsubscribe = onAuthStateChanged(auth, user => {
                    unsubscribe(); 
                    if (user) resolve(user);
                    else reject(new Error("unauthenticated"));
                });
            } catch (error) {
                console.error("[Auth Modular Import Error]", error);
                reject(new Error("sdk_missing"));
            }
        });
    };

    if (btnPay) {
        btnPay.addEventListener('click', async () => {
            try {
                document.getElementById('btn-pay-text').textContent = 'Initializing Secure Gateway...';
                btnPay.disabled = true;
                errorBox.style.display = 'none';
                
                let user;
                try {
                    user = await requireAuth();
                } catch (err) {
                    if (err.message === "sdk_missing") {
                         throw new Error("Firebase Auth module could not be loaded. Check network connection.");
                    }
                    window.location.href = `/login.html?redirect=${encodeURIComponent(window.location.href)}`;
                    return;
                }
                
                const idToken = await user.getIdToken();

                const activeLang = localStorage.getItem('danah-lang') || document.documentElement.getAttribute('lang') || 'en';
                // ARCHITECTURE SHIFT: Clean Redirect Payload with Zero-Trust Parameters & i18n
                const payload = {
                    cartId: targetCartId,
                    collection: targetCollection,
                    quantity: currentQty,
                    lang: activeLang,
                    successUrl: "https://danahtravel836.web.app/payment_test.html",
                    backUrl: "https://danahtravel836.web.app/payment_test.html?status=canceled"
                };

                // Request the secure checkout URL from your backend
                const response = await fetch('https://api-xoc3s3equa-uc.a.run.app/api/payments/moyasar-charge', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${idToken}`
                    },
                    body: JSON.stringify(payload)
                });

                const data = await response.json();

                if (!response.ok || !data.success) {
                    throw new Error(data.error || "Gateway initialization failed.");
                }

                // Redirect the browser entirely to Moyasar's secure hosted page
                if (data.paymentUrl) {
                    window.location.href = data.paymentUrl;
                } else {
                    throw new Error("Moyasar did not return a valid checkout link.");
                }

            } catch (error) {
                console.error("[Checkout Flow Error]", error);
                errorBox.textContent = error.message;
                errorBox.style.display = 'block';
                document.getElementById('btn-pay-text').textContent = 'Proceed to Secure Payment';
                btnPay.disabled = false;
            }
        });
    }
});