// src/assets/js/api-client.js
import { auth } from './firebase-init.js';

/**
 * Core wrapper for fetch() that automatically retrieves the latest JWT 
 * and attaches it to the Authorization header.
 */
export async function secureFetch(endpoint, options = {}) {
    const user = auth.currentUser;
    
    if (!user) {
        console.error("Transmission aborted: No authenticated session found.");
        window.location.href = '/login'; // Redirect to login
        throw new Error("Unauthorized context.");
    }

    // Force fetch a fresh token if expired, otherwise use cached
    const token = await user.getIdToken();
    
    const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...options.headers
    };

    try {
        const response = await fetch(endpoint, { ...options, headers });
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error || `HTTP ${response.status}`);
        }
        
        return data;
    } catch (error) {
        console.error(`[API Integration Error] -> ${endpoint}:`, error.message);
        throw error;
    }
}