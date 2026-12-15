// kpi-loader.js – KPI hydration helper for the admin command center.
//
// NOTE: admin-dashboard.js currently owns KPI hydration (it also fills the
// trend/sub-label elements). This module is kept as a standalone helper but is
// intentionally NOT imported there, so two writers never race over the same
// kpi-* DOM ids.
import { collection, query, where, getDocs, Timestamp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const DB_WAIT_INTERVAL_MS = 200;
const DB_WAIT_MAX_ATTEMPTS = 25; // 25 x 200ms = 5s, then give up

export async function initDashboardKPIs(attempt = 0) {
    const db = window.DanahFirebase?.db;

    // Firebase init is async; retry for a bounded window instead of polling forever.
    if (!db) {
        if (attempt >= DB_WAIT_MAX_ATTEMPTS) {
            console.warn('[KPI] Firebase not ready — KPI hydration skipped.');
            return;
        }
        setTimeout(() => initDashboardKPIs(attempt + 1), DB_WAIT_INTERVAL_MS);
        return;
    }

    try {
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);

        // `payments` documents are keyed on `createdAt` (matches admin-dashboard.js
        // and payment-admin-page.js); `timestamp` does not exist on these docs.
        const revQuery = query(
            collection(db, "payments"),
            where("createdAt", ">=", Timestamp.fromDate(todayStart))
        );
        const revSnap = await getDocs(revQuery);

        let totalRevenueToday = 0;
        revSnap.forEach(doc => {
            totalRevenueToday += Number(doc.data().amount || 0);
        });

        // Same status normalisation the dashboard table uses.
        const pendingQuery = query(
            collection(db, "Itineraries"),
            where("status", "in", ["PROCESSING", "PENDING"])
        );
        const pendingSnap = await getDocs(pendingQuery);

        // Visa requests live in `reservation_requests`, not `credentials`.
        const visaQuery = query(
            collection(db, "reservation_requests"),
            where("status", "==", "new")
        );
        const visaSnap = await getDocs(visaQuery);

        // "Active clients" = non-admin users, matching the dashboard KPI card.
        const usersSnap = await getDocs(collection(db, "users"));
        let activeClientsCount = 0;
        usersSnap.forEach(d => {
            if (d.data().role !== 'admin') activeClientsCount++;
        });

        const revEl = document.getElementById('kpi-rev');
        const bookEl = document.getElementById('kpi-book');
        const visaEl = document.getElementById('kpi-visa');
        const clientsEl = document.getElementById('kpi-clients');

        if (revEl) revEl.textContent = window.formatSAR
            ? window.formatSAR(totalRevenueToday)
            : `SAR ${totalRevenueToday.toLocaleString()}`;
        if (bookEl) bookEl.textContent = pendingSnap.size;
        if (visaEl) visaEl.textContent = visaSnap.size;
        if (clientsEl) clientsEl.textContent = activeClientsCount;

    } catch (error) {
        console.error("KPI Hydration Failure:", error);
    }
}
