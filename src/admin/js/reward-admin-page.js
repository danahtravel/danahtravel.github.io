// ==========================================
// REWARDS & POINTS COMMAND CENTER (v12 Unified)
// File: admin/js/reward-admin-page.js
// ==========================================
import { 
    collection, getDocs, doc, serverTimestamp, runTransaction 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db, auth;

// ---------- MAIN DATA LOADER ----------
async function loadRewardsData() {
    if (!db) return;

    try {
        const usersSnap = await getDocs(collection(db, 'users'));
        const usersTbody = document.getElementById('users-points-tbody');
        const userSelect = document.getElementById('adj-user-uid');
        
        if (usersTbody) usersTbody.innerHTML = '';
        if (userSelect) userSelect.innerHTML = '<option value="">-- Choose User --</option>';

        let totalPoints = 0;
        let activeEarners = 0;
        let userMap = {};

        usersSnap.forEach(docSnap => {
            const data = docSnap.data();
            const uid = docSnap.id;
            const pts = parseInt(data.danahpoints || '0', 10);
            totalPoints += pts;
            if (pts > 0) activeEarners++;
            userMap[uid] = data.fullName || data.email || uid;

            if (usersTbody) {
                usersTbody.innerHTML += `
                    <tr>
                        <td><strong>${data.fullName || 'N/A'}</strong><br><small style="color:var(--text-muted);">${uid.substring(0,8)}...</small></td>
                        <td>${data.email || 'N/A'}</td>
                        <td><span style="color:var(--green); font-weight:600;">${pts} pts</span></td>
                        <td><span class="badge-status active">${data.accountStatus || 'active'}</span></td>
                    </tr>
                `;
            }

            if (userSelect) {
                userSelect.innerHTML += `<option value="${uid}">${data.fullName || data.email} (${pts} pts)</option>`;
            }
        });

        const kpiTotal = document.getElementById('kpi-total-points');
        const kpiEarners = document.getElementById('kpi-active-earners');
        if (kpiTotal) kpiTotal.innerText = totalPoints.toLocaleString();
        if (kpiEarners) kpiEarners.innerText = activeEarners;

        const txSnap = await getDocs(collection(db, 'rewards_transactions'));
        const txTbody = document.getElementById('rewards-tx-tbody');
        if (txTbody) txTbody.innerHTML = '';
        
        let txCount = 0;

        txSnap.forEach(docSnap => {
            txCount++;
            const tx = docSnap.data();
            const userName = userMap[tx.uid] || tx.uid?.substring(0,8) || 'System';
            const timeSec = tx.timestamp?._seconds ? new Date(tx.timestamp._seconds * 1000).toLocaleDateString() : 'Recent';

            if (txTbody) {
                txTbody.innerHTML += `
                    <tr>
                        <td><strong>${userName}</strong><br><small style="color:var(--text-muted);">Src: ${tx.source || 'manual'}</small></td>
                        <td><span class="badge-status ${tx.type === 'EARN' ? 'success' : 'warning'}">${tx.type || 'EARN'}</span></td>
                        <td><strong>${tx.type === 'REDEEM' ? '-' : '+'}${tx.points}</strong></td>
                        <td><small>${timeSec}</small></td>
                    </tr>
                `;
            }
        });

        const kpiTx = document.getElementById('kpi-total-tx');
        if (kpiTx) kpiTx.innerText = txCount;

    } catch (err) {
        console.error("[Defensive Boundary] Error loading rewards data:", err);
        window.showToast?.('error', 'Database Error', 'Failed to fetch rewards telemetry.');
    }
}

// ---------- TRANSACTION ENGINE ----------
function setupModalTriggers() {
    const modal = document.getElementById('adjust-points-modal');
    const openBtn = document.getElementById('btn-open-adjust-modal');
    const closeBtn = document.getElementById('btn-close-modal');
    const form = document.getElementById('adjust-points-form');

    if (openBtn && modal) openBtn.addEventListener('click', () => { modal.style.display = 'flex'; });
    if (closeBtn && modal) closeBtn.addEventListener('click', () => { modal.style.display = 'none'; });

    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const uid = document.getElementById('adj-user-uid').value;
            const type = document.getElementById('adj-type').value;
            const points = parseInt(document.getElementById('adj-points').value, 10);
            const source = document.getElementById('adj-source').value;

            if (!uid || !points || !db) return;

            try {
                window.showToast?.('info', 'Processing', 'Executing secure point transaction...');
                
                await runTransaction(db, async (transaction) => {
                    const userRef = doc(db, 'users', uid);
                    const userDoc = await transaction.get(userRef);
                    if (!userDoc.exists()) throw "User does not exist!";

                    const currentPts = parseInt(userDoc.data().danahpoints || '0', 10);
                    const newPts = type === 'EARN' ? currentPts + points : Math.max(0, currentPts - points);

                    transaction.update(userRef, { danahpoints: newPts.toString() });

                    const newTxRef = doc(collection(db, 'rewards_transactions'));
                    transaction.set(newTxRef, {
                        uid: uid,
                        type: type,
                        points: points,
                        source: source,
                        timestamp: serverTimestamp()
                    });
                });

                if (modal) modal.style.display = 'none';
                form.reset();
                window.showToast?.('success', 'Points Updated', 'Successfully adjusted user points and logged transaction.');
                await loadRewardsData();
            } catch (err) {
                console.error("[Transaction Error]: ", err);
                window.showToast?.('error', 'Operation Failed', err.toString());
            }
        });
    }
}

// ---------- INITIALIZATION LOCK ----------
function initRewardSystem() {
    db = window.DanahFirebase?.db;
    auth = window.DanahFirebase?.auth;
    
    if (!db) {
        console.error("Critical Failure: Database not found in global scope.");
        return;
    }

    setupModalTriggers();
    loadRewardsData();
}

// ----------------------------------------------------------------------
// BOOT SEQUENCE: Synchronized with Global Auth Bridge
// ----------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    if (window.DanahFirebase?.db) {
        initRewardSystem();
    } else {
        window.addEventListener('admin-auth-ready', initRewardSystem);
    }
});