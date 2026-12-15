// ==========================================
// TANGO DELTA / TANGO OMEGA MIKE - FULL ENGINE
// File: admin/js/hr-operations-page.js
// ==========================================
import { 
  collection, getDocs, doc, updateDoc, query, where, orderBy, limit 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { assignTask, logStaffAction } from "./hr-operations.js";

let db;
let auth;

let staffListCache = [];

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
  const key = 'admin.status.' + String(status || '').toLowerCase();
  return T(key, String(status || '').toUpperCase());
}

function initHROperations() {
    if (!document.getElementById('tasks-tbody')) return;
    db = window.DanahFirebase?.db;
    auth = window.DanahFirebase?.auth;
    if (!db) {
        window.addEventListener('admin-auth-ready', initHROperations, { once: true });
        return;
    }
    initHRTabs();
    preloadStaffList().then(() => {
        loadTaskQueue();
        loadAuditTrail();
        loadCandidates();
    });
}

if (typeof window.danahOnPageReady === 'function') {
    window.danahOnPageReady(initHROperations);
} else {
    document.addEventListener('DOMContentLoaded', initHROperations);
}

function initHRTabs() {
    document.querySelectorAll('#hr-tabs .t-tab').forEach(btn => {
        if (btn.dataset.bound === '1') return;
        btn.dataset.bound = '1';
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
            rowsHtml += buildTaskRow('support_tickets', T('admin.hr.typeSupport', 'Support Ticket'), d.id, data.subject || data.message, data.assignedTo, data.status || 'open');
        });

        requestsSnap.forEach(d => {
            const data = d.data();
            rowsHtml += buildTaskRow('reservation_requests', T('admin.hr.typeReservation', 'Reservation'), d.id, data.destination || data.fullName, data.assignedTo, data.status || 'new');
        });

        tbody.innerHTML = rowsHtml || `<tr><td colspan="5" class="text-center py-4 text-muted">${esc(T('admin.hr.tasksEmpty', 'No pending tasks in command queue.'))}</td></tr>`;
        
        bindDispatchActions();
    } catch (err) {
        console.error("[TD/TOM] Failed to load task queue:", err);
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">${esc(T('admin.hr.tasksError', 'Failed to load dispatch telemetry.'))}</td></tr>`;
    }
}

function buildTaskRow(colName, typeLabel, id, summary, assignedTo, status) {
    const staffOptionsHtml = staffListCache.map(s => `
        <option value="${esc(s.email)}" ${assignedTo === s.email ? 'selected' : ''}>${esc(s.fullName || s.email)}</option>
    `).join('');

    const statusBadgeClass = 
        status === 'resolved' ? 'success' : 
        status === 'in_progress' ? 'blue' : 
        status === 'escalated' ? 'danger' : 'warning';

    return `
        <tr>
            <td>
                <strong>${esc(typeLabel)}</strong><br>
                <code style="font-size:0.75rem; color:var(--text-muted);">${esc(String(id).substring(0,8))}...</code>
            </td>
            <td>
                <span class="text-truncate" style="max-width:200px; display:inline-block;" title="${esc(summary || '')}">
                    ${esc(summary || T('admin.hr.noSummary', 'No summary provided'))}
                </span>
            </td>
            <td>
                <select class="form-control form-control-sm dispatch-select" data-col="${esc(colName)}" data-id="${esc(id)}" style="font-size:0.8rem; min-width:140px;">
                    <option value="">${esc(T('admin.hr.unassigned', '-- Unassigned --'))}</option>
                    ${staffOptionsHtml}
                </select>
            </td>
            <td>
                <span class="badge-status ${statusBadgeClass}">${esc(statusLabel(status))}</span>
            </td>
            <td class="text-end">
                <div class="row-actions" style="justify-content: flex-end;">
                    <button class="ra-btn approve btn-claim-task" data-col="${esc(colName)}" data-id="${esc(id)}" title="${esc(T('admin.hr.claimTitle', 'Claim Ownership (Assign to Me)'))}" aria-label="${esc(T('admin.hr.claimTitle', 'Claim Ownership (Assign to Me)'))}">
                        <i class="fas fa-user-check"></i>
                    </button>
                    <button class="ra-btn warn btn-resolve-task" data-col="${esc(colName)}" data-id="${esc(id)}" data-status="${esc(status)}" title="${esc(T('admin.hr.cycleTitle', 'Cycle Task Status'))}" aria-label="${esc(T('admin.hr.cycleTitle', 'Cycle Task Status'))}">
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
                window.showToast?.('success', T('admin.hr.taskReassigned', 'Task Reassigned'), T('admin.hr.taskReassignedMsg', 'Dispatched to {email}').replace('{email}', targetStaffEmail));
                loadTaskQueue();
            }
        });
    });

    // 2. Claim Ownership Button
    document.querySelectorAll('.btn-claim-task').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const { col, id } = e.currentTarget.dataset;
            const user = auth?.currentUser;
            if (!user) return;

            const ok = await assignTask(col, id, user.email);
            if (ok) {
                window.showToast?.('success', T('admin.hr.ownershipLocked', 'Ownership Locked'), T('admin.hr.ownershipLockedMsg', 'Task successfully claimed.'));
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
                
                window.showToast?.('info', T('admin.hr.statusUpdated', 'Status Updated'), T('admin.hr.statusUpdatedMsg', 'Task state changed to {status}').replace('{status}', statusLabel(nextStatus)));
                loadTaskQueue();
            } catch (err) {
                console.error("[TD/TOM] Status update error:", err);
                window.showToast?.('error', T('admin.hr.updateFailed', 'Update Failed'), T('admin.hr.updateFailedMsg', 'Firestore write rejected.'));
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
            tbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-muted">${esc(T('admin.hr.auditEmpty', 'No audit logs recorded.'))}</td></tr>`;
            return;
        }

        snap.forEach(d => {
            const log = d.data();
            const time = log.timestamp?.toDate ? log.timestamp.toDate().toLocaleString(T('admin.locale', 'en-US')) : T('admin.hr.recent', 'Recent');
            tbody.innerHTML += `
                <tr>
                    <td><strong>${esc(log.actorEmail || T('admin.hr.system', 'System'))}</strong></td>
                    <td><code>${esc(log.action)}</code></td>
                    <td><small>${esc(log.target)}</small></td>
                    <td><small>${esc(time)}</small></td>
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
            tbody.innerHTML = `<tr><td colspan="5" class="text-center py-4 text-muted">${esc(T('admin.hr.candidatesEmpty', 'No candidate applications pending.'))}</td></tr>`;
            return;
        }

        snap.forEach(d => {
            const app = d.data();
            tbody.innerHTML += `
                <tr>
                    <td><strong>${esc(app.fullName || T('admin.hr.applicant', 'Applicant'))}</strong></td>
                    <td>${esc(app.email || T('admin.hr.na', 'N/A'))}</td>
                    <td>${esc(app.category || T('admin.hr.generalFreelancer', 'General Freelancer'))}</td>
                    <td><span class="badge-status warning">${esc(statusLabel(app.status || 'pending'))}</span></td>
                    <td class="text-end">
                        <button class="ra-btn approve" title="${esc(T('admin.hr.approveCandidate', 'Approve Candidate'))}" aria-label="${esc(T('admin.hr.approveCandidate', 'Approve Candidate'))}"><i class="fas fa-check"></i></button>
                    </td>
                </tr>
            `;
        });
    } catch (err) {
        console.error("[TD/TOM] ATS load error:", err);
    }
}

document.addEventListener('danah-lang-change', () => {
    if (document.getElementById('tasks-tbody')) {
        loadTaskQueue();
        loadAuditTrail();
        loadCandidates();
    }
});
