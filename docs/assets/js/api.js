import { initializeApp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-analytics.js";
import { 
    getAuth, 
    onAuthStateChanged, 
    signOut, 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";
import { 
    getFirestore, 
    doc, 
    getDoc, 
    setDoc 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// Initialize Firebase
const firebaseConfig = {
  apiKey: "AIzaSyDiXrLjbA8_2fCPddfd0w9_mkraeeTeTYc",
  authDomain: "danahtravel836.firebaseapp.com",
  projectId: "danahtravel836",
  storageBucket: "danahtravel836.firebasestorage.app",
  messagingSenderId: "350903867457",
  appId: "1:350903867457:web:bdb1b290a712bf97d44ec0",
  measurementId: "G-Z24072JCMW"
};

const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
const auth = getAuth(app);
const db = getFirestore(app);

// The Global API Object
window.DanahAPI = {
    // ----------------------------------------------------------------------
    // 1. AUTHENTICATION MODULE (Replaces auth.js)
    // ----------------------------------------------------------------------
    signup: async (email, password) => {
        return await createUserWithEmailAndPassword(auth, email, password);
    },
    login: async (email, password) => {
        return await signInWithEmailAndPassword(auth, email, password);
    },
    logout: async () => {
        await signOut(auth);
        window.location.replace('/login.html');
    },
    onAuthChange: (callback) => {
        onAuthStateChanged(auth, callback);
    },

    // ----------------------------------------------------------------------
    // 2. FIRESTORE DATABASE MODULE
    // ----------------------------------------------------------------------
    createUserProfile: async (uid, fullName, email) => {
        const userRef = doc(db, "users", uid);
        await setDoc(userRef, {
            uid: uid,
            fullName: fullName,
            email: email,
            phone: '',
            passport: '',
            role: 'client',
            createdAt: new Date().toISOString()
        });
    },
    getUserProfile: async (uid) => {
        const userRef = doc(db, "users", uid);
        const docSnap = await getDoc(userRef);
        return docSnap.exists() ? docSnap.data() : null;
    },
    updateUserProfileDB: async (uid, data) => {
        const userRef = doc(db, "users", uid);
        await setDoc(userRef, data, { merge: true });
    },
    getUserRole: async (uid) => {
        const profile = await window.DanahAPI.getUserProfile(uid);
        return profile ? profile.role : 'client';
    },

    // ----------------------------------------------------------------------
    // 3. SECURE BACKEND BRIDGE (Replaces api-client.js)
    // Automatically attaches the cryptographically verified JWT to every request
    // ----------------------------------------------------------------------
    secureFetch: async (endpoint, options = {}) => {
        const user = auth.currentUser;
        
        if (!user) {
            console.error("Transmission aborted: No authenticated session found.");
            window.location.href = '/login.html'; 
            throw new Error("Unauthorized context.");
        }

        const token = await user.getIdToken();
        const headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            ...options.headers
        };

        try {
            const response = await fetch(endpoint, { ...options, headers });
            const data = await response.json();
            
            if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
            return data;
        } catch (error) {
            console.error(`[API Integration Error] -> ${endpoint}:`, error.message);
            throw error;
        }
    }
};

// Export raw instances for complex page controllers that need native Firebase access
window.DanahFirebase = { auth, db };