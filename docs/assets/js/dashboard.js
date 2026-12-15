(function () {
  'use strict';
/* ============================================================
   MAIN JAVASCRIPT
   All interactive features for Danah Travel & Tourism
============================================================ */
/* ---- CLIENT DASHBOARD ROUTE GUARD ----------------- */

document.addEventListener('DOMContentLoaded', () => {
    function checkAuth() {
        if (!window.DanahAPI || !window.DanahAPI.onAuthChange) {
            setTimeout(checkAuth, 50); // Await API mount
            return;
        }

        window.DanahAPI.onAuthChange(async (user) => {
            // 1. Boot Intruders
            if (!user) {
                window.location.replace('/login.html');
                return;
            }

            // 2. Prevent Admin UI crossover
            const role = await window.DanahAPI.getUserRole(user.uid);
            if (role === 'admin') {
                window.location.replace('/admin/index.html');
                return;
            }

            // 3. Authorized Client. Boot Dashboard.
            bootDashboard(user);
        });
    }

    checkAuth();
});

function bootDashboard(user) {
    // We will expand this function to hydrate the UI and fetch bookings
    console.log("Client environment successfully mounted for:", user.email);
}
})();