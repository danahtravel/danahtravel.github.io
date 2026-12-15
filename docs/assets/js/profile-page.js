import { updateProfile } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";

(function () {
    'use strict';

    document.addEventListener('DOMContentLoaded', () => {
        const form = document.getElementById('profile-form');
        const msgBox = document.getElementById('profile-msg');
        const btn = document.getElementById('btn-save-profile');

        // Form DOM Pointers
        const ui = {
            name: document.getElementById('prof-name'),
            email: document.getElementById('prof-email'),
            phone: document.getElementById('prof-phone'),
            passport: document.getElementById('prof-passport')
        };

        let activeUser = null;

        // 1. Route Guard & Data Hydration (With Deep-Linking Upgrade)
        function checkAuthAndLoad() {
            if (!window.DanahAPI || !window.DanahAPI.onAuthChange) {
                setTimeout(checkAuthAndLoad, 50);
                return;
            }

            window.DanahAPI.onAuthChange(async (user) => {
                if (!user) {
                    // UPGRADE 2: Remember they tried to visit the profile before kicking them to login
                    sessionStorage.setItem('return_url', window.location.pathname);
                    window.location.replace('/login.html');
                    return;
                }

                activeUser = user;

                // Load basic Auth data
                if (ui.email) ui.email.value = user.email || '';
                if (ui.name) ui.name.value = user.displayName || '';

                // Load extended Firestore data
                try {
                    const dbData = await window.DanahAPI.getUserProfile(user.uid);
                    if (dbData) {
                        if (dbData.phone && ui.phone) ui.phone.value = dbData.phone;
                        if (dbData.passport && ui.passport) ui.passport.value = dbData.passport;
                    }
                } catch (error) {
                    console.error("Data Hydration Fault:", error);
                }
            });
        }
        
        checkAuthAndLoad();

        // 2. Execution Phase: Save Profile
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (!activeUser) return;

                const ogBtnHtml = btn.innerHTML;
                btn.disabled = true;
                btn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i> Saving...';
                if (msgBox) msgBox.style.display = 'none';

                const newName = ui.name ? ui.name.value.trim() : activeUser.displayName;
                const newPhone = ui.phone ? ui.phone.value.trim() : '';
                const newPassport = ui.passport ? ui.passport.value.trim() : '';

                try {
                    // A. Update Native Firebase Auth (JWT Payload)
                    if (newName !== activeUser.displayName) {
                        await updateProfile(activeUser, { displayName: newName });
                    }

                    // B. Update Firestore Database (Custom Fields)
                    await window.DanahAPI.updateUserProfileDB(activeUser.uid, {
                        fullName: newName,
                        phone: newPhone,
                        passport: newPassport,
                        updatedAt: new Date().toISOString()
                    });

                    // Success State
                    showMsg('Profile updated successfully!', 'success');
                    
                    // Manually trigger a DOM update for the navbar without refreshing
                    const navName = document.getElementById('user-display-name');
                    if (navName) navName.textContent = newName.split(' ')[0];

                } catch (error) {
                    console.error("Profile update error:", error);
                    showMsg('Failed to update profile. Please try again.', 'error');
                } finally {
                    btn.disabled = false;
                    btn.innerHTML = ogBtnHtml;
                }
            });
        }

        // Helper: Display Messages
        function showMsg(text, type) {
            if (!msgBox) return;
            msgBox.innerHTML = `<i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-triangle'} me-2"></i> ${text}`;
            msgBox.className = `alert mb-4 fw-semibold small rounded-3 alert-${type === 'success' ? 'success' : 'danger'}`;
            msgBox.style.display = 'block';
        }
    });
})();