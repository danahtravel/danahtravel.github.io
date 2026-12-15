/* ============================================================================
   DANAH TRAVEL — UNIFIED FIREBASE BRIDGE
   ----------------------------------------------------------------------------
   Replaces BOTH the old `firebase-init.js` (SDK 10.8.0) and `api.js` (SDK 12.14.0).
   There must be exactly ONE of these loaded per page, BEFORE any *-page.js script.

   It exposes three globals that the existing page controllers already call:
     • window.DanahAuth      – thin auth verbs (login / signup / logout)
     • window.DanahAPI       – auth + Firestore + secure backend + role resolution
     • window.DanahFirebase  – raw { app, auth, db } for pages needing native access

   Roles are CLAIMS-FIRST: privileged roles (admin / hr / employee) come from
   Firebase Auth custom claims (set server-side only). Everyone else falls back to
   the Firestore `role` field, which defaults to 'customer' — ONE spelling, project-wide.
   ============================================================================ */

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-analytics.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js";

/* ---- 1. SINGLE APP INITIALIZATION ---------------------------------------- */
const firebaseConfig = {
  apiKey: "AIzaSyDiXrLjbA8_2fCPddfd0w9_mkraeeTeTYc",
  authDomain: "danahtravel836.firebaseapp.com",
  projectId: "danahtravel836",
  storageBucket: "danahtravel836.firebasestorage.app",
  messagingSenderId: "350903867457",
  appId: "1:350903867457:web:bdb1b290a712bf97d44ec0",
  measurementId: "G-Z24072JCMW"
};

const CONFIG = {
    env: window.location.hostname.includes('localhost') ? 'dev' : 'prod',
};

const COLLECTIONS = {
    USERS: 'users',
    PACKAGES: 'packages',
    ORDERS: 'payment_orders',
    BOOKINGS: 'bookings'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Safe Analytics Initialization
isSupported().then((supported) => { 
    if (supported) {
        try {
            getAnalytics(app);
        } catch (e) {
            console.warn("Analytics suppressed (AdBlocker/Local dev).");
        }
    } 
}).catch(() => console.warn("Analytics blocked or unsupported."));


/* ---- 2. ROUTE TABLE ------------------------------------------------------ */
const ROUTES = {
  login: "/login/",
  dashboard: "/dashboard/",
  admin: "/admin/",
  productRoom: "/product_room/"
};

/* ---- 3. ROLE RESOLUTION (CLAIMS-FIRST) ----------------------------------- */
async function resolveRole(uid) {
  const user = auth.currentUser;
  if (!user) return "guest";

  const token = await user.getIdTokenResult(true);
  if (token.claims.admin === true)    return "admin";
  if (token.claims.hr === true)       return "hr";
  if (token.claims.employee === true) return "employee";

  const targetUid = uid || user.uid;
  try {
    const snap = await getDoc(doc(db, COLLECTIONS.USERS, targetUid));
    return snap.exists() ? (snap.data().role || "customer") : "customer";
  } catch (_) {
    return "customer";
  }
}

/* ---- 4. INTERNAL HELPER: LAST LOGIN SYNC --------------------------------- */
async function syncLastLogin(user) {
    if (!user) return;
    try {
        const userRef = doc(db, COLLECTIONS.USERS, user.uid);
        const docSnap = await getDoc(userRef);
        
        if (docSnap.exists()) {
            await updateDoc(userRef, { lastLogin: serverTimestamp() });
        } else {
            // First time OAuth login fallback
            await setDoc(userRef, {
                email: user.email,
                displayName: user.displayName || 'New Traveler',
                role: 'customer',
                danahpoints: "0",
                createdAt: serverTimestamp(),
                lastLogin: serverTimestamp()
            }, { merge: true });
        }
    } catch (error) {
        console.warn("[DanahAuth] Non-fatal error syncing lastLogin:", error);
    }
}

/* ---- 5. THIN AUTH VERBS (window.DanahAuth) ------------------------------- */
window.DanahAuth = {
  login: async (email, password) => {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      await syncLastLogin(credential.user);
      return credential;
  },
  signup: async (email, password) => {
      // Note: Cloud Function 'onUserSignup' handles the initial Firestore document creation.
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      return credential;
  },
  logout: () => signOut(auth),
  googleLogin: async () => {
      const provider = new GoogleAuthProvider();
      const credential = await signInWithPopup(auth, provider);
      await syncLastLogin(credential.user);
      return credential;
  }
};

/* ---- 6. MAIN API SURFACE (window.DanahAPI) ------------------------------- */
window.DanahAPI = {
  onAuthChange: (callback) => {
      onAuthStateChanged(auth, (user) => {
          window.dispatchEvent(new CustomEvent('danah-ready', { detail: { user } }));
          if (callback) callback(user);
      });
  },
  logout: async () => {
    await signOut(auth);
    window.location.replace(ROUTES.login);
  },

  /* -- Firestore: user profiles -- */
  // FIXED: Uses merge: true to avoid overwriting the Cloud Function's default data
  createUserProfile: async (uid, fullName, email) => {
    await setDoc(doc(db, COLLECTIONS.USERS, uid), {
      fullName,
      email,
      phone: "",
      passport: "", 
    }, { merge: true }); 
  },
  
  getUserProfile: async (uid) => {
    const snap = await getDoc(doc(db, COLLECTIONS.USERS, uid));
    return snap.exists() ? snap.data() : null;
  },
  
  updateUserProfileDB: async (uid, data) => {
    await setDoc(doc(db, COLLECTIONS.USERS, uid), data, { merge: true });
  },

  /* -- Roles -- */
  getUserRole: (uid) => resolveRole(uid),

  /* -- Secure backend bridge -- */
  secureFetch: async (endpoint, options = {}) => {
    const user = auth.currentUser;
    if (!user) {
      window.location.href = ROUTES.login;
      throw new Error("Unauthorized context.");
    }
    const token = await user.getIdToken();
    const res = await fetch(endpoint, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
        ...options.headers
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  },

  /* -- Payment Bridge -- */
  initiatePayment: async (uid, pkg) => {
    // Zero-trust: the amount is never sent. The backend prices the item
    // from Firestore and Moyasar creates the hosted invoice.
    const cartId = pkg && (pkg.id || pkg.cartId);
    if (!cartId) throw new Error("A package reference is required to start payment.");

    const origin = window.location.origin;
    return await window.DanahAPI.secureFetch('/api/payments/moyasar-charge', {
      method: 'POST',
      body: JSON.stringify({
        cartId,
        collection: pkg.collection || 'products',
        quantity: pkg.quantity || 1,
        lang: localStorage.getItem('danah-lang') === 'ar' ? 'ar' : 'en',
        successUrl: origin + '/payment_status/',
        backUrl: origin + '/payment_status/?cancelled=1'
      })
    });
  },
  initiatePayPal: async (_uid, _pkg) => {
    throw new Error("PayPal is not enabled yet. Please choose card payment once live.");
  },
  
  /* -- Notification Bridge -- */
  notify: (msg, type = 'error') => {
      const box = document.getElementById('checkout-msg');
      if(box) {
          box.textContent = msg;
          box.style.display = 'block';
      } else {
          console.error(`[DanahNotification] ${type.toUpperCase()}: ${msg}`);
      }
  }
};

/* ---- 7. RAW INSTANCES (window.DanahFirebase) ----------------------------- */
const storage = getStorage(app);
window.DanahFirebase = { app, auth, db, storage };

/* ---- 8. Module exports ---------------------------------------------------- */
export { app, auth, db, ROUTES };