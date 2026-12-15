(function () {
    'use strict';
    /* ---- LOGIN PAGE CONTROLLER ------------------------------ */

    // 1. Password Visibility Toggle
    const togglePassword = document.getElementById('togglePassword');
    const passwordInput = document.getElementById('loginPassword');

    if (togglePassword) {
        togglePassword.addEventListener('click', () => {
            const isPassword = passwordInput.getAttribute('type') === 'password';
            passwordInput.setAttribute('type', isPassword ? 'text' : 'password');
            
            const icon = togglePassword.querySelector('i');
            icon.classList.toggle('fa-eye', !isPassword);
            icon.classList.toggle('fa-eye-slash', isPassword);
        });
    }

    // --- NEW: Helper function to sync lastLogin silently ---
    async function syncLastLogin(user) {
        if (!user || !user.uid) return;
        try {
            // Dynamically import Firestore from the exact CDN version your app uses
            const { getFirestore, doc, updateDoc, setDoc, serverTimestamp, getDoc } = await import(
                "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js"
            );
            
            // Access the global DB instance (assuming firebase-init.js exposes it)
            // If window.DanahFirebase.db isn't available, we initialize getFirestore()
            const db = (window.DanahFirebase && window.DanahFirebase.db) ? window.DanahFirebase.db : getFirestore();
            const userRef = doc(db, 'users', user.uid);
            
            const docSnap = await getDoc(userRef);
            
            if (docSnap.exists()) {
                await updateDoc(userRef, { lastLogin: serverTimestamp() });
            } else {
                // Fallback for first-time OAuth users before Cloud Function finishes
                await setDoc(userRef, {
                    email: user.email,
                    displayName: user.displayName || 'New Traveler',
                    role: 'customer',
                    danahpoints: "0",
                    createdAt: serverTimestamp(),
                    lastLogin: serverTimestamp()
                }, { merge: true });
            }
            console.log("[Auth] lastLogin timestamp synced.");
        } catch (error) {
            console.warn("[Auth] Non-fatal error syncing lastLogin:", error);
        }
    }
    // -------------------------------------------------------

    // 2. Form Submission & Custom Claims Authentication
    const loginForm = document.getElementById('loginForm');
    const loginMsg = document.getElementById('login-msg');

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const email = document.getElementById('loginEmail').value.trim(); 
            const pass = document.getElementById('loginPassword').value;
            const submitBtn = loginForm.querySelector('button[type="submit"]');
            const originalBtnContent = submitBtn.innerHTML;
            
            if (!email || !pass) {
                showError("Please enter both email and password.");
                return;
            }

            // UI Loading State
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Authenticating...';
            if (loginMsg) loginMsg.style.display = 'none';

            try {
                // Keep your established abstraction layer
                const userCredential = await window.DanahAuth.login(email, pass);
                const user = userCredential.user;
                
                // NEW: Sync the last login timestamp immediately
                await syncLastLogin(user);
                
                // Force token refresh to ensure we have the latest claims (replaces DanahAPI.getUserRole)
                const tokenResult = await user.getIdTokenResult(true);
                
                // Execute RBAC Decision Branch via Custom Claims
                if (tokenResult.claims && tokenResult.claims.admin) {
                    window.location.replace('/admin/');
                } else {
                    // --- INTENT ROUTER INTERCEPTOR (Preserved) ---
                    const pendingPackageId = sessionStorage.getItem('pending_package');

                    if (pendingPackageId) {
                        // Clear memory and teleport to checkout
                        sessionStorage.removeItem('pending_package');
                        window.location.replace(`/product_room.html?id=${pendingPackageId}`);
                    } else {
                        // Normal client login
                        window.location.replace('/dashboard/');
                    }
                }
                
            } catch (error) {
                // Restore button state accurately
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalBtnContent;
                
                // Parse Firebase error codes into human-readable text
                showError(getFriendlyErrorMessage(error.code));
            }
        });
    }

    // Helper: Display Error in UI
    function showError(message) {
        if (loginMsg) {
            loginMsg.innerHTML = `<i class="fas fa-exclamation-circle me-1"></i> ${message}`;
            loginMsg.style.display = 'block';
        } else {
            alert(message);
        }
    }

    // Helper: Translate Firebase Error Codes
    function getFriendlyErrorMessage(errorCode) {
        switch (errorCode) {
            case 'auth/user-not-found':
            case 'auth/wrong-password':
            case 'auth/invalid-credential':
                return "Invalid email or password. Please try again.";
            case 'auth/too-many-requests':
                return "Too many failed attempts. Please try again later.";
            case 'auth/network-request-failed':
                return "Network error. Please check your internet connection.";
            default:
                return "An error occurred during login. Please try again.";
        }
    }
    
    // --- SOCIAL LOGIN HANDLERS ---
    const googleBtn = document.getElementById('googleSignupBtn') || document.getElementById('googleLoginBtn');
    const appleBtn = document.getElementById('appleSignupBtn') || document.getElementById('appleLoginBtn');

    if (googleBtn) {
        googleBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            const originalHtml = googleBtn.innerHTML;
            
            try {
                googleBtn.disabled = true;
                googleBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Connecting...';
                
                // Correct OAuth call
                const userCredential = await window.DanahAuth.googleLogin();
                const user = userCredential.user;
                
                // NEW: Sync the last login timestamp immediately
                await syncLastLogin(user);
                
                // Force token refresh to get latest claims
                const tokenResult = await user.getIdTokenResult(true);
                
                // HYBRID RBAC CHECK
                let isAdmin = tokenResult.claims && tokenResult.claims.admin;
                
                if (!isAdmin) {
                    const profile = await window.DanahAPI.getUserProfile(user.uid);
                    if (profile && profile.role === 'admin') {
                        isAdmin = true;
                    }
                }
                
                // Execute RBAC Decision Branch
                if (isAdmin) {
                    window.location.replace('/admin/');
                } else {
                    const pendingPackageId = sessionStorage.getItem('pending_package');
                    if (pendingPackageId) {
                        sessionStorage.removeItem('pending_package');
                        window.location.replace(`/product_room.html?id=${pendingPackageId}`);
                    } else {
                        window.location.replace('/dashboard/');
                    }
                }
                
            } catch (error) {
                // Correct button reset
                googleBtn.disabled = false;
                googleBtn.innerHTML = originalHtml;
                showError(getFriendlyErrorMessage(error.code));
            }
        });
    }

    if (appleBtn) {
        appleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            showError("Apple Sign-In is pending developer certificate generation.");
        });
    }
})();