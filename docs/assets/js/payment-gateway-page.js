(function () {
    'use strict';

    /* ============================================================
       PAYMENT GATEWAY CONTROLLER
       Handles UI state, formatting, and API handoffs for checkout
    ============================================================ */

    // 1. DOM Element Caching
    const ui = {
        radios: document.querySelectorAll('input[name="payment_gateway"]'),
        methodCards: document.querySelectorAll('.payment-method-card'),
        stripeZone: document.getElementById('card-input-zone'),
        inputs: {
            name: document.getElementById('cc-name'),
            number: document.getElementById('cc-number'),
            exp: document.getElementById('cc-exp'),
            cvc: document.getElementById('cc-cvc')
        },
        icons: {
            visa: document.getElementById('icon-visa'),
            mastercard: document.getElementById('icon-mastercard'),
            amex: document.getElementById('icon-amex')
        },
        summary: {
            title: document.getElementById('summary-pkg-title'),
            price: document.getElementById('summary-pkg-price'),
            total: document.getElementById('summary-total')
        },
        btnProcess: document.getElementById('btn-process-payment'),
        msgBox: document.getElementById('checkout-msg')
    };

    // Global State for current transaction
    let activePackage = null;
    let currentUser = null;

    /* ---- 2. INITIALIZATION & HYDRATION ---- */
    window.addEventListener('danah-ready', (e) => {
        const user = e.detail.user;
        if (!user) {
            window.location.replace('/login.html?redirect=/payment_test.html');
        } else {
            currentUser = user;
            hydrateOrderSummary();
        }

        bindUIEvents();
    });

    // Pulls the selected package data from the previous page's session state
    function hydrateOrderSummary() {
        const rawData = sessionStorage.getItem('pending_checkout');
        
        if (!rawData) {
            // Fallback: If accessed directly without selection, send back to pricing
            window.location.href = '/packages_pricing';
            return;
        }

        try {
            activePackage = JSON.parse(rawData);
            
            // Format to USD Currency
            const formatter = new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD',
                minimumFractionDigits: 2
            });

            ui.summary.title.textContent = activePackage.title;
            ui.summary.price.textContent = formatter.format(activePackage.price);
            ui.summary.total.textContent = formatter.format(activePackage.price); // Taxes/Fees handled via Stripe Billing later

        } catch (e) {
            console.error("Hydration Error:", e);
            sessionStorage.removeItem('pending_checkout');
            window.location.href = '/packages_pricing';
        }
    }

    /* ---- 3. UI EVENT BINDING (ANIMATIONS & FORMATTING) ---- */
    function bindUIEvents() {
        // Radio Selection Accordion
        ui.radios.forEach(radio => {
            radio.addEventListener('change', (e) => {
                ui.methodCards.forEach(c => {
                    c.style.borderColor = 'var(--border)';
                    c.style.background = 'var(--bg-card)';
                });
                
                const activeCard = e.target.closest('.payment-method-card');
                activeCard.style.borderColor = 'var(--blue)';
                activeCard.style.background = 'rgba(59, 130, 246, 0.03)';

                if (e.target.value === 'stripe') {
                    ui.stripeZone.classList.add('active');
                } else {
                    ui.stripeZone.classList.remove('active');
                }
            });
        });

        // Credit Card Number Formatting & Brand Detection
        if (ui.inputs.number) {
            ui.inputs.number.addEventListener('input', (e) => {
                let val = e.target.value.replace(/\D/g, ''); 
                
                // Reset Icons
                Object.values(ui.icons).forEach(icon => icon.classList.remove('active'));
                
                // BIN Detection (Bank Identification Number)
                if (val.startsWith('4')) ui.icons.visa.classList.add('active');
                else if (val.match(/^5[1-5]/)) ui.icons.mastercard.classList.add('active');
                else if (val.match(/^3[47]/)) ui.icons.amex.classList.add('active');

                // Inject spacing every 4 digits
                let formatted = val.match(/.{1,4}/g);
                e.target.value = formatted ? formatted.join(' ') : val;
            });
        }

        // Expiry Date Formatting (MM/YY)
        if (ui.inputs.exp) {
            ui.inputs.exp.addEventListener('input', (e) => {
                let val = e.target.value.replace(/\D/g, '');
                if (val.length >= 2) val = val.substring(0, 2) + '/' + val.substring(2, 4);
                e.target.value = val;
            });
        }

        // CVC Lock to numbers
        if (ui.inputs.cvc) {
            ui.inputs.cvc.addEventListener('input', (e) => {
                e.target.value = e.target.value.replace(/\D/g, ''); 
            });
        }

        // Main Execution Listener
        ui.btnProcess.addEventListener('click', handlePaymentExecution);
    }

    /* ---- 4. PAYMENT EXECUTION LOGIC ---- */
    async function handlePaymentExecution(e) {
        e.preventDefault();
        
        // UI Lock State
        const originalBtnText = ui.btnProcess.innerHTML;
        ui.btnProcess.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Initializing Secure Gateway...';
        ui.btnProcess.disabled = true;
        ui.msgBox.style.display = 'none';

        const selectedGateway = document.querySelector('input[name="payment_gateway"]:checked').value;

        try {
            if (selectedGateway === 'stripe') {
                // Pre-flight Client Validation (Basic length checks before hitting server)
                if (ui.inputs.number.value.length < 15) throw new Error("Invalid Card Number", { cause: 'cc-number' });
                if (ui.inputs.exp.value.length < 5) throw new Error("Invalid Expiry Date", { cause: 'cc-exp' });
                if (ui.inputs.cvc.value.length < 3) throw new Error("Invalid Security Code", { cause: 'cc-cvc' });

                // Call the API layer (Defined in api.js)
                if (window.DanahAPI && window.DanahAPI.initiatePayment) {
                    await window.DanahAPI.initiatePayment(currentUser.uid, activePackage);
                } else {
                    throw new Error("API Layer Disconnected. System Error.");
                }
            } 
            else if (selectedGateway === 'paypal') {
                // Phase 2: PayPal Integration Endpoint
                if (window.DanahAPI && window.DanahAPI.initiatePayPal) {
                    await window.DanahAPI.initiatePayPal(currentUser.uid, activePackage);
                } else {
                    throw new Error("PayPal services are currently offline. Please use Stripe.");
                }
            }

        } catch (error) {
            console.error("Transaction Error:", error);
            
            // Visual Error State via the Central Bridge
            window.DanahAPI.notify(error.message || "An unexpected error occurred processing your request.", 'error');
            
            // Shake animation for specific inputs
            if (error.cause) triggerError(error.cause);

            // Unlock UI
            ui.btnProcess.innerHTML = originalBtnText;
            ui.btnProcess.disabled = false;
        }
    }

    /* ---- 5. UI UTILITIES ---- */
    function triggerError(inputId) {
        const el = document.getElementById(inputId);
        if(!el) return;
        el.classList.remove('input-error'); 
        void el.offsetWidth; // Force DOM reflow to restart animation
        el.classList.add('input-error');
        setTimeout(() => el.classList.remove('input-error'), 3000);
    }

})();