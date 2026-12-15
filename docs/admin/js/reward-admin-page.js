// ==========================================
// REWARDS & POINTS COMMAND CENTER (v12 Unified)
// File: admin/js/reward-admin-page.js
// ==========================================
import { 
    collection, getDocs, doc, serverTimestamp, runTransaction 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db, auth;

function T(key, fallback) {
    if (typeof window.danahT === 'function') return window.danahT(key, fallback);
    return fallback !== undefined ? fallback : key;
}

function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function statusLabel(status) {
    const s = String(status || 'active');
    return T('admin.status.' + s.toLowerCase(), s);
}

// ---------- MAIN DATA LOADER ----------
async function loadRewardsData() {
    if (!db) return;

    try {
        const usersSnap = await getDocs(collection(db, 'users'));
        const usersTbody = document.getElementById('users-points-tbody');
        const userSelect = document.getElementById('adj-user-uid');
        
        if (usersTbody) usersTbody.innerHTML = '';
        if (userSelect) userSelect.innerHTML = `<option value="">${esc(T('admin.rewards.chooseUser', '-- Choose User --'))}</option>`;

        let totalPoints = 0;
        let activeEarners = 0;
        let userMap = {};
        const ptsUnit = T('admin.rewards.ptsUnit', 'pts');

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
                        <td><strong>${esc(data.fullName || T('admin.rewards.na', 'N/A'))}</strong><br><small style="color:var(--text-muted);">${esc(uid.substring(0,8))}...</small></td>
                        <td>${esc(data.email || T('admin.rewards.na', 'N/A'))}</td>
                        <td><span style="color:var(--green); font-weight:600;">${pts} ${esc(ptsUnit)}</span></td>
                        <td><span class="badge-status active">${esc(statusLabel(data.accountStatus || 'active'))}</span></td>
                    </tr>
                `;
            }

            if (userSelect) {
                userSelect.innerHTML += `<option value="${esc(uid)}">${esc(data.fullName || data.email)} (${pts} ${esc(ptsUnit)})</option>`;
            }
        });

        if (usersTbody && !usersSnap.size) {
            usersTbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-muted">${esc(T('admin.rewards.emptyUsers', 'No users found.'))}</td></tr>`;
        }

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
            const userName = userMap[tx.uid] || tx.uid?.substring(0,8) || T('admin.rewards.system', 'System');
            const timeSec = tx.timestamp?._seconds ? new Date(tx.timestamp._seconds * 1000).toLocaleDateString(T('admin.locale', 'en-US')) : T('admin.rewards.recent', 'Recent');
            const typeLabel = tx.type === 'REDEEM' ? T('admin.rewards.redeem', 'REDEEM') : T('admin.rewards.earn', 'EARN');

            if (txTbody) {
                txTbody.innerHTML += `
                    <tr>
                        <td><strong>${esc(userName)}</strong><br><small style="color:var(--text-muted);">${esc(T('admin.rewards.srcLabel', 'Src:'))} ${esc(tx.source || T('admin.rewards.manual', 'manual'))}</small></td>
                        <td><span class="badge-status ${tx.type === 'EARN' ? 'success' : 'warning'}">${esc(typeLabel)}</span></td>
                        <td><strong>${tx.type === 'REDEEM' ? '-' : '+'}${esc(tx.points)}</strong></td>
                        <td><small>${esc(timeSec)}</small></td>
                    </tr>
                `;
            }
        });

        if (txTbody && !txSnap.size) {
            txTbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-muted">${esc(T('admin.rewards.emptyTx', 'No reward transactions recorded.'))}</td></tr>`;
        }

        const kpiTx = document.getElementById('kpi-total-tx');
        if (kpiTx) kpiTx.innerText = txCount;

    } catch (err) {
        console.error("[Defensive Boundary] Error loading rewards data:", err);
        window.showToast?.('error', T('admin.rewards.dbError', 'Database Error'), T('admin.rewards.dbErrorMsg', 'Failed to fetch rewards telemetry.'));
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
                window.showToast?.('info', T('admin.rewards.processing', 'Processing'), T('admin.rewards.processingMsg', 'Executing secure point transaction...'));
                
                await runTransaction(db, async (transaction) => {
                    const userRef = doc(db, 'users', uid);
                    const userDoc = await transaction.get(userRef);
                    if (!userDoc.exists()) throw new Error(T('admin.rewards.userNotFound', 'User does not exist!'));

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
                window.showToast?.('success', T('admin.rewards.updated', 'Points Updated'), T('admin.rewards.updatedMsg', 'Successfully adjusted user points and logged transaction.'));
                await loadRewardsData();
            } catch (err) {
                console.error("[Transaction Error]: ", err);
                const msg = (err && err.message) ? err.message : String(err);
                window.showToast?.('error', T('admin.rewards.failed', 'Operation Failed'), msg);
            }
        });
    }
}

// ---------- INITIALIZATION LOCK ----------
function initRewardSystem() {
    if (!document.getElementById('users-points-tbody')) return;
    db = window.DanahFirebase?.db;
    auth = window.DanahFirebase?.auth;
    
    if (!db) {
        console.error("Critical Failure: Database not found in global scope.");
        window.addEventListener('admin-auth-ready', () => {
            db = window.DanahFirebase?.db;
            if (db) loadRewardsData();
        }, { once: true });
        return;
    }

    setupModalTriggers();
    loadRewardsData();
}

// ----------------------------------------------------------------------
// BOOT SEQUENCE: Synchronized with Global Auth Bridge
// ----------------------------------------------------------------------
if (typeof window.danahOnPageReady === 'function') {
    window.danahOnPageReady(initRewardSystem);
} else {
    document.addEventListener('DOMContentLoaded', initRewardSystem);
}

document.addEventListener('danah-lang-change', () => {
    if (document.getElementById('users-points-tbody')) loadRewardsData();
});
