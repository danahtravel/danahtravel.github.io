import { 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";

window.DanahAuth = {
    // Signup Logic
    signup: async (email, password, displayName) => {
        try {
            const userCredential = await createUserWithEmailAndPassword(window.DanahFirebase.auth, email, password);
            // Optional: Update profile with display name
            return userCredential.user;
        } catch (error) {
            throw error;
        }
    },

    // Login Logic
    login: async (email, password) => {
        try {
            return await signInWithEmailAndPassword(window.DanahFirebase.auth, email, password);
        } catch (error) {
            throw error;
        }
    }
};