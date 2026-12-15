// ==========================================
// TANGO DELTA / TANGO OMEGA MIKE - FULL ENGINE
// File: admin/js/hr-operations-page.js
// ==========================================
import { 
  collection, getDocs, doc, updateDoc, query, where, orderBy, limit 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { assignTask, logStaffAction } from "./hr-operations.js";

const db = window.DanahFirebase.db;
const auth = window.DanahFirebase.auth;

let staffListCache = [];

// Remove the raw DOMContentLoaded block and replace with:
function initHROperations() {
    initHRTabs();
    preloadStaffList().then(() => {
        loadTaskQueue();
        loadAuditTrail();
        loadCandidates();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    if (window.DanahFirebase?.db) {
        initHROperations();
    } else {
        window.addEventListener('admin-auth-ready', initHROperations);
    }
});

function initHRTabs() {
    document.querySelectorAll('#hr-tabs .t-tab').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('#hr-tabs .t-tab').forEach(t => t.classList.remove('on'));
            e.currentTarget.classList.add('on');
            
            const targetId = e.currentTarget.dataset.target;
            document.querySelectorAll('.hr-panel').forEach(p => p.style.display = 'none');
            const panel = document.getElementById(targetId);
            if (panel) panel.style.display = 'block';
        });
    });
}

// Preload active staff/admins for the Dispatch Matrix
async function preloadStaffList() {
    try {
        const q = query(collection(db, 'users'), where('role', '==', 'admin'));
        const snap = await getDocs(q);
        staffListCache = [];
        snap.forEach(d => {
            staffListCache.push({ uid: d.id, ...d.data() });
        });
    } catch (err) {
        console.error("[TD/TOM] Failed to preload staff directory:", err);
    }
}

// Render Task Dispatch Matrix
async function loadTaskQueue() {
    const tbody = document.getElementById('tasks-tbody');
    if (!tbody) return;

    try {
        const ticketsSnap = await getDocs(collection(db, 'support_tickets'));
        const requestsSnap = await getDocs(collection(db, 'reservation_requests'));
        
        tbody.innerHTML = '';
        let rowsHtml = '';

        ticketsSnap.forEach(d => {
            const data = d.data();
            rowsHtml += buildTaskRow('support_tickets', 'Support Ticket', d.id, data.subject || data.message, data.assignedTo, data.status || 'open');
        });

        requestsSnap.forEach(d => {
            const data = d.data();
            rowsHtml += buildTaskRow('reservation_requests', 'Reservation', d.id, data.destination || data.fullName, data.assignedTo, data.status || 'new');
        });

        tbody.innerHTML = rowsHtml || '<tr><td colspan="5" class="text-center py-4 text-muted">No pending tasks in command queue.</td></tr>';
        
        bindDispatchActions();
    } catch (err) {
        console.error("[TD/TOM] Failed to load task queue:", err);
        tbody.innerHTML = '<tr><td colspan="5" class="text-center text-danger py-4">Failed to load dispatch telemetry.</td></tr>';
    }
}

function buildTaskRow(colName, typeLabel, id, summary, assignedTo, status) {
    const staffOptionsHtml = staffListCache.map(s => `
        <option value="${s.email}" ${assignedTo === s.email ? 'selected' : ''}>${s.fullName || s.email}</option>
    `).join('');

    const statusBadgeClass = 
        status === 'resolved' ? 'success' : 
        status === 'in_progress' ? 'blue' : 
        status === 'escalated' ? 'danger' : 'warning';

    return `
        <tr>
            <td>
                <strong>${typeLabel}</strong><br>
                <code style="font-size:0.75rem; color:var(--text-muted);">${id.substring(0,8)}...</code>
            </td>
            <td>
                <span class="text-truncate" style="max-width:200px; display:inline-block;" title="${summary || ''}">
                    ${summary || 'No summary provided'}
                </span>
            </td>
            <td>
                <select class="form-control form-control-sm dispatch-select" data-col="${colName}" data-id="${id}" style="font-size:0.8rem; min-width:140px;">
                    <option value="">-- Unassigned --</option>
                    ${staffOptionsHtml}
                </select>
            </td>
            <td>
                <span class="badge-status ${statusBadgeClass}">${status.toUpperCase()}</span>
            </td>
            <td class="text-end">
                <div class="row-actions" style="justify-content: flex-end;">
                    <button class="ra-btn approve btn-claim-task" data-col="${colName}" data-id="${id}" title="Claim Ownership (Assign to Me)">
                        <i class="fas fa-user-check"></i>
                    </button>
                    <button class="ra-btn warn btn-resolve-task" data-col="${colName}" data-id="${id}" data-status="${status}" title="Cycle Task Status">
                        <i class="fas fa-check-double"></i>
                    </button>
                </div>
            </td>
        </tr>
    `;
}

function bindDispatchActions() {
    // 1. Direct Reassignment Selector (Master Admin Dispatch)
    document.querySelectorAll('.dispatch-select').forEach(select => {
        select.addEventListener('change', async (e) => {
            const col = e.target.dataset.col;
            const id = e.target.dataset.id;
            const targetStaffEmail = e.target.value;

            if (!targetStaffEmail) return;

            const ok = await assignTask(col, id, targetStaffEmail);
            if (ok) {
                window.showToast?.('success', 'Task Reassigned', `Dispatched to ${targetStaffEmail}`);
                loadTaskQueue();
            }
        });
    });

    // 2. Claim Ownership Button
    document.querySelectorAll('.btn-claim-task').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const { col, id } = e.currentTarget.dataset;
            const user = auth.currentUser;
            if (!user) return;

            const ok = await assignTask(col, id, user.email);
            if (ok) {
                window.showToast?.('success', 'Ownership Locked', 'Task successfully claimed.');
                loadTaskQueue();
            }
        });
    });

    // 3. Status State Machine (Cycles open -> in_progress -> resolved)
    document.querySelectorAll('.btn-resolve-task').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const { col, id, status } = e.currentTarget.dataset;
            const nextStatus = status === 'resolved' ? 'open' : status === 'in_progress' ? 'resolved' : 'in_progress';

            try {
                const docRef = doc(db, col, id);
                await updateDoc(docRef, { status: nextStatus });
                await logStaffAction('CYCLE_TASK_STATUS', `${col}/${id}`, { newStatus: nextStatus });
                
                window.showToast?.('info', 'Status Updated', `Task state changed to ${nextStatus.toUpperCase()}`);
                loadTaskQueue();
            } catch (err) {
                console.error("[TD/TOM] Status update error:", err);
                window.showToast?.('error', 'Update Failed', 'Firestore write rejected.');
            }
        });
    });
}

// Audit Trail Telemetry Stream
async function loadAuditTrail() {
    const tbody = document.getElementById('audit-tbody');
    if (!tbody) return;

    try {
        const q = query(collection(db, 'staff_audit_trail'), orderBy('timestamp', 'desc'), limit(50));
        const snap = await getDocs(q);
        
        tbody.innerHTML = '';
        if (snap.empty) {
            tbody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-muted">No audit logs recorded.</td></tr>';
            return;
        }

        snap.forEach(d => {
            const log = d.data();
            const time = log.timestamp?.toDate ? log.timestamp.toDate().toLocaleString() : 'Recent';
            tbody.innerHTML += `
                <tr>
                    <td><strong>${log.actorEmail || 'System'}</strong></td>
                    <td><code>${log.action}</code></td>
                    <td><small>${log.target}</small></td>
                    <td><small>${time}</small></td>
                </tr>
            `;
        });
    } catch (err) {
        console.error("[TD/TOM] Audit load error:", err);
    }
}

// ATS Candidate Stream
async function loadCandidates() {
    const tbody = document.getElementById('ats-tbody');
    if (!tbody) return;

    try {
        const snap = await getDocs(collection(db, 'hr_applications'));
        tbody.innerHTML = '';

        if (snap.empty) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted">No candidate applications pending.</td></tr>';
            return;
        }

        snap.forEach(d => {
            const app = d.data();
            tbody.innerHTML += `
                <tr>
                    <td><strong>${app.fullName || 'Applicant'}</strong></td>
                    <td>${app.email || 'N/A'}</td>
                    <td>${app.category || 'General Freelancer'}</td>
                    <td><span class="badge-status warning">${app.status || 'pending'}</span></td>
                    <td class="text-end">
                        <button class="ra-btn approve" title="Approve Candidate"><i class="fas fa-check"></i></button>
                    </td>
                </tr>
            `;
        });
    } catch (err) {
        console.error("[TD/TOM] ATS load error:", err);
    }
}