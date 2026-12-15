import { getAuth } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js";

const auth = getAuth();

export const AdminAPI = {
    /**
     * securely calls a Cloud Function using the Admin's JWT
     */
    callFunction: async (endpoint, payload = {}) => {
        const user = auth.currentUser;
        if (!user) throw new Error("Unauthorized");

        const token = await user.getIdToken();
        
        try {
            const response = await fetch(`/api/admin/${endpoint}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}` // Passes the JWT to Node.js
                },
                body: JSON.stringify(payload)
            });
            
            return await response.json();
        } catch (error) {
            console.error(`Admin API Error [${endpoint}]:`, error);
            throw error;
        }
    }
};

// Make it globally available to inline HTML buttons if needed
window.AdminAPI = AdminAPI;