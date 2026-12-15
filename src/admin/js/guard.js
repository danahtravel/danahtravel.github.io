/* ============================================================
   JWT COMPARTMENT GUARD – admin/js/guard.js
   Checks admin claim + Firestore role fallback, unblocks UI.
============================================================ */
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

document.documentElement.style.display = 'none'; // Hide immediately

// (Removed the broken setTimeout block)

function initGuard() {
    // Wait for BOTH Auth and Firestore to be mounted globally
    if (window.DanahFirebase && window.DanahFirebase.auth && window.DanahFirebase.db) {
        const auth = window.DanahFirebase.auth;
        const db = window.DanahFirebase.db;
        
        onAuthStateChanged(auth, async (user) => {

            if (!user) {
                window.location.replace('/login/');
                return;
            }

            try {
                // 1. Primary Check: JWT Custom Claims
                const idTokenResult = await user.getIdTokenResult();
                let isAdmin = (idTokenResult.claims.admin === true || idTokenResult.claims.email === "admin@danahtravel.sa");

                // 2. Fallback Check: Firestore Users Collection (Matches your firestore.rules)
                if (!isAdmin) {
                    const userRef = doc(db, "users", user.uid);
                    const userSnap = await getDoc(userRef);
                    if (userSnap.exists() && userSnap.data().role === 'admin') {
                        isAdmin = true;
                    }
                }

                if (isAdmin) {
                    // --- MASTER ADMIN UI UNLOCK ---
                    // Add your absolute super-admin emails here
                    const masterAdmins = [
                        "admin@danahtravel.sa", 
                        "danah.travel.comp@gmail.com", 
                        "mhstudios.836@gmail.com"
                    ];
                    
                    if (masterAdmins.includes(user.email)) {
                        const accessBtn = document.getElementById('nav-access-control');
                        if (accessBtn) accessBtn.style.display = 'flex'; // Use flex to match sidebar CSS
                    }

                    // Admin verified: Unhide page and broadcast event
                    console.log("[Guard] Access Granted. Welcome to Command Center.");
                    document.documentElement.style.display = '';
                    window.dispatchEvent(new CustomEvent('admin-auth-ready', { detail: { uid: user.uid } }));
                } else {
                    console.warn("Security: Non-admin tried to access admin compartment.", user.email);
                    window.location.replace('/login/');
                }
            } catch (error) {
                console.error("JWT/Firestore verification failed:", error);
                window.location.replace('/login/');
            }
        });
    } else {
        // If not ready, check again in 50ms
        setTimeout(initGuard, 50);
    }
}

initGuard();