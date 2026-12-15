(function () {
    'use strict';
    /* ---- SIGNUP PAGE CONTROLLER ------------------------------ */

    // 1. Password Visibility Toggles (Handles both input fields)
    const toggleButtons = document.querySelectorAll('.toggle-password');
    toggleButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-target');
            const inputField = document.getElementById(targetId);
            
            const isPassword = inputField.getAttribute('type') === 'password';
            inputField.setAttribute('type', isPassword ? 'text' : 'password');
            
            const icon = btn.querySelector('i');
            icon.classList.toggle('fa-eye', !isPassword);
            icon.classList.toggle('fa-eye-slash', isPassword);
        });
    });

    // 2. Form Submission & User Registration
    const signupForm = document.getElementById('signupForm');
    const signupMsg = document.getElementById('signup-msg');

    if (signupForm) {
        signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const name = document.getElementById('signupName').value.trim();
            const email = document.getElementById('signupEmail').value.trim();
            const pass = document.getElementById('signupPassword').value;
            const confirm = document.getElementById('signupConfirm').value;
            const submitBtn = signupForm.querySelector('button[type="submit"]');
            
            // --- Validation Phase ---
            if (!name || !email || !pass) {
                showError("Please fill out all required fields.");
                return;
            }
            
            if (pass !== confirm) {
                showError("Passwords do not match.");
                return;
            }

            if (pass.length < 6) {
                showError("Password must be at least 6 characters long.");
                return;
            }

            // --- Execution Phase ---
            const originalBtnContent = submitBtn.innerHTML;
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Creating Account...';
            if (signupMsg) signupMsg.style.display = 'none';

            try {
                // 1. Create the Authentication Token
                const userCredential = await window.DanahAuth.signup(email, pass);
                const user = userCredential.user;

                // 2. Register the user profile & role in Firestore Database
                await window.DanahAPI.createUserProfile(user.uid, name, email);
                
                // 3. Update profile with name natively
                const { updateProfile } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js");
                await updateProfile(user, { displayName: name });
                
                // --- INTENT ROUTER INTERCEPTOR ---
                const pendingPackageId = sessionStorage.getItem('pending_package');

                if (pendingPackageId) {
                    // Clear the memory to prevent infinite loops later
                    sessionStorage.removeItem('pending_package');
                    // Teleport directly to the product room checkout pipeline
                    window.location.replace(`/product_room.html?id=${pendingPackageId}`);
                } else {
                    // Normal auth flow
                    window.location.replace('/dashboard/');
                }
                
            } catch (error) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalBtnContent;
                showError(getFriendlyErrorMessage(error.code));
            }
        });
    }

    // Helper: Display Error in UI
    function showError(message) {
        if (signupMsg) {
            signupMsg.innerHTML = `<i class="fas fa-exclamation-circle me-1"></i> ${message}`;
            signupMsg.style.display = 'block';
        } else {
            alert(message);
        }
    }

    // Helper: Translate Firebase Error Codes
    function getFriendlyErrorMessage(errorCode) {
        switch (errorCode) {
            case 'auth/email-already-in-use':
                return "This email is already registered. Please log in.";
            case 'auth/invalid-email':
                return "Please enter a valid email address.";
            case 'auth/weak-password':
                return "Your password is too weak. Please use a stronger password.";
            case 'auth/network-request-failed':
                return "Network error. Please check your internet connection.";
            default:
                return "An error occurred during registration. Please try again.";
        }
    }
	
	// --- SOCIAL LOGIN HANDLERS ---
    const googleBtn = document.getElementById('googleSignupBtn') || document.getElementById('googleLoginBtn');
    const appleBtn = document.getElementById('appleSignupBtn') || document.getElementById('appleLoginBtn');

    if (googleBtn) {
        googleBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            try {
                const originalHtml = googleBtn.innerHTML;
                googleBtn.disabled = true;
                googleBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Connecting...';
                
                const userCredential = await window.DanahAuth.googleLogin();
                const user = userCredential.user;
                
                // Ensure profile exists in Firestore (critical for your RBAC architecture)
                const existingProfile = await window.DanahAPI.getUserProfile(user.uid);
                if (!existingProfile) {
                    await window.DanahAPI.createUserProfile(user.uid, user.displayName || 'Guest', user.email);
                }

                // Intent Router Interceptor
                const pendingPackageId = sessionStorage.getItem('pending_package');
                if (pendingPackageId) {
                    sessionStorage.removeItem('pending_package');
                    window.location.replace(`/product_room.html?id=${pendingPackageId}`);
                } else {
                    window.location.replace('/dashboard/');
                }
                
            } catch (error) {
                googleBtn.disabled = false;
                googleBtn.innerHTML = '<i class="fab fa-google me-2"></i>Google';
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