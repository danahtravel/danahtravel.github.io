import { collection, getDocs, doc, updateDoc, query } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db, auth;

const ROLE_OPTIONS = ['admin', 'staff', 'agent', 'customer'];
const ROLE_KEYS = {
    admin: 'admin.users.role.admin',
    staff: 'admin.users.role.staff',
    agent: 'admin.users.role.agent',
    customer: 'admin.users.role.customer'
};
const ROLE_LABELS = {
    admin: 'Admin',
    staff: 'Staff',
    agent: 'Agent',
    customer: 'Customer'
};

function T(key, fallback) {
    if (typeof window.danahT === 'function') return window.danahT(key, fallback);
    return (fallback !== undefined) ? fallback : key;
}

function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function initFirebaseRefs() {
    if (window.DanahFirebase) {
        db = window.DanahFirebase.db;
        auth = window.DanahFirebase.auth;
    }
}

let cachedUsers = [];
let activeRoleFilter = 'all';
let pendingLoad = false;

function normalizeRole(role) {
    const r = String(role || 'customer').toLowerCase();
    if (r === 'user') return 'customer';
    if (ROLE_OPTIONS.indexOf(r) !== -1) return r;
    return 'customer';
}

// ----- FETCH ALL USERS FROM FIRESTORE -----
async function loadUsers() {
    initFirebaseRefs();

    if (!db || !auth || !auth.currentUser) {
        console.warn("Auth session initializing, deferring user directory load...");
        return;
    }
    if (pendingLoad) return;

    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    const loadingRow = `<tr><td colspan="6" class="text-center py-4">${esc(T('admin.users.fetching', 'Fetching directory...'))}</td></tr>`;
    try {
        pendingLoad = true;
        tbody.innerHTML = loadingRow;

        const q = query(collection(db, "users"));
        const snap = await getDocs(q);

        cachedUsers = [];
        snap.forEach(docSnap => {
            cachedUsers.push({
                uid: docSnap.id,
                ...docSnap.data()
            });
        });

        updateTabCounts();
        renderUserTable();
    } catch (err) {
        console.error("Failed to load users:", err);
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">${esc(T('admin.users.error', 'Error loading users. Ensure Admin permissions are granted.'))}</td></tr>`;
    } finally {
        pendingLoad = false;
    }
}

// ----- UPDATE TAB COUNTS -----
function updateTabCounts() {
    const total = cachedUsers.length;
    const admins = cachedUsers.filter(u => normalizeRole(u.role) === 'admin').length;
    const staff = cachedUsers.filter(u => normalizeRole(u.role) === 'staff').length;
    const agents = cachedUsers.filter(u => normalizeRole(u.role) === 'agent').length;
    const clients = total - admins - staff - agents;

    const setCount = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };
    setCount('count-all', total);
    setCount('count-admin', admins);
    setCount('count-staff', staff);
    setCount('count-agent', agents);
    setCount('count-user', clients);
}

// ----- RENDER USER TABLE -----
function renderUserTable() {
    initFirebaseRefs();
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    const searchVal = document.getElementById('user-search-input')?.value.toLowerCase() || '';
    const currentAdminUid = auth?.currentUser?.uid;

    let filtered = cachedUsers.filter(user => {
        const role = normalizeRole(user.role);
        const matchesRole = activeRoleFilter === 'all' ||
            (activeRoleFilter === 'admin' && role === 'admin') ||
            (activeRoleFilter === 'staff' && role === 'staff') ||
            (activeRoleFilter === 'agent' && role === 'agent') ||
            (activeRoleFilter === 'customer' && role === 'customer') ||
            (activeRoleFilter === 'user' && role !== 'admin');

        const searchTarget = `${user.fullName || user.displayName || ''} ${user.email || ''} ${user.uid}`.toLowerCase();
        const matchesSearch = !searchVal || searchTarget.includes(searchVal);

        return matchesRole && matchesSearch;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">${esc(T('admin.users.empty', 'No users found matching filter.'))}</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map(user => {
        const role = normalizeRole(user.role);
        const isAdmin = role === 'admin';
        const isSuspended = user.accountStatus === 'suspended';
        const isSelf = user.uid === currentAdminUid;

        const roleBadgeClass = role === 'admin' ? 'purple' : (role === 'staff' ? 'blue' : (role === 'agent' ? 'blue' : 'gray'));
        const roleIcon = role === 'admin' ? 'fa-shield-halved' : (role === 'staff' ? 'fa-user-tie' : (role === 'agent' ? 'fa-user-gear' : 'fa-user'));
        const roleLabel = T(ROLE_KEYS[role] || ROLE_KEYS.customer, ROLE_LABELS[role] || role);
        const roleBadge = `<span class="status-badge ${roleBadgeClass}"><i class="fas ${roleIcon} me-1"></i> ${esc(roleLabel)}</span>`;

        const statusBadge = isSuspended
            ? `<span class="status-badge danger">${esc(T('admin.users.status.suspended', 'Suspended'))}</span>`
            : `<span class="status-badge good">${esc(T('admin.users.status.active', 'Active'))}</span>`;

        const createdAt = user.createdAt?.toDate
            ? user.createdAt.toDate().toLocaleDateString(T('admin.locale', 'en-US'), { month: 'short', day: 'numeric', year: 'numeric' })
            : '—';

        const optionsHtml = ROLE_OPTIONS.map(opt => {
            const selected = opt === role ? ' selected' : '';
            return `<option value="${opt}"${selected}>${esc(T(ROLE_KEYS[opt], ROLE_LABELS[opt]))}</option>`;
        }).join('');

        return `
            <tr>
                <td class="client-cell">
                    <div class="name">${esc(user.fullName || user.displayName || T('admin.users.unnamed', 'Unnamed User'))} ${isSelf ? `<small class="text-muted">(${esc(T('admin.users.you', 'You'))})</small>` : ''}</div>
                    <div class="email">${esc(user.email || T('admin.users.noEmail', 'No email attached'))}</div>
                </td>
                <td>${roleBadge}</td>
                <td>${statusBadge}</td>
                <td><code style="font-size:.75rem;color:var(--text-muted);">${esc(user.uid)}</code></td>
                <td style="font-size:.8rem;color:var(--text-muted);">${esc(createdAt)}</td>
                <td class="text-end">
                    <div class="row-actions" style="justify-content: flex-end; align-items: center; gap: 6px;">
                        <select class="form-select form-select-sm role-select"
                                data-action="set-role"
                                data-uid="${esc(user.uid)}"
                                data-current-role="${esc(role)}"
                                ${isSelf ? 'disabled' : ''}
                                aria-label="${esc(T('admin.users.roleSelectAria', 'Assign role'))}"
                                style="width:auto; min-width:112px; font-size:.76rem; min-height:30px; padding: 4px 26px 4px 10px;">
                            ${optionsHtml}
                        </select>
                        ${!isSelf ? `
                            <button class="ra-btn ${isAdmin ? 'warn' : 'approve'}"
                                    title="${esc(isAdmin ? T('admin.users.revokeAdmin', 'Revoke Admin Role') : T('admin.users.promoteAdmin', 'Promote to Admin'))}"
                                    aria-label="${esc(isAdmin ? T('admin.users.revokeAdmin', 'Revoke Admin Role') : T('admin.users.promoteAdmin', 'Promote to Admin'))}"
                                    data-action="toggle-admin"
                                    data-uid="${esc(user.uid)}"
                                    data-is-admin="${isAdmin}">
                                <i class="fas ${isAdmin ? 'fa-user-minus' : 'fa-user-shield'}"></i>
                            </button>

                            <button class="ra-btn delete"
                                    title="${esc(isSuspended ? T('admin.users.reactivate', 'Reactivate User') : T('admin.users.suspend', 'Suspend Account'))}"
                                    aria-label="${esc(isSuspended ? T('admin.users.reactivate', 'Reactivate User') : T('admin.users.suspend', 'Suspend Account'))}"
                                    data-action="toggle-status"
                                    data-uid="${esc(user.uid)}"
                                    data-is-suspended="${isSuspended}">
                                <i class="fas ${isSuspended ? 'fa-user-check' : 'fa-user-slash'}"></i>
                            </button>
                        ` : `<span class="text-muted" style="font-size:.75rem;padding:0 8px;">${esc(T('admin.users.activeSession', 'Active Session'))}</span>`}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

// ----- FILTER TAB SWITCHER -----
function filterUserRole(role, btn) {
    activeRoleFilter = role;
    document.querySelectorAll('#role-tabs .t-tab').forEach(t => t.classList.remove('on'));
    if (btn) btn.classList.add('on');
    renderUserTable();
}

async function updateUserRole(targetUid, newRole) {
    initFirebaseRefs();
    const role = normalizeRole(newRole);
    try {
        const userRef = doc(db, "users", targetUid);
        await updateDoc(userRef, { role });

        const targetInCache = cachedUsers.find(u => u.uid === targetUid);
        if (targetInCache) targetInCache.role = role;

        updateTabCounts();
        renderUserTable();

        if (window.showToast) {
            window.showToast(
                'success',
                T('admin.users.roleUpdated', 'Role Updated'),
                T('admin.users.roleUpdatedMsg', 'User is now assigned as {role}.').replace('{role}', T(ROLE_KEYS[role], ROLE_LABELS[role]))
            );
        }
    } catch (err) {
        console.error("Failed to alter role:", err);
        window.showToast?.('error', T('admin.users.updateFailed', 'Update Failed'), T('admin.users.roleUpdateFailed', 'Permission denied or role update failed. Verify your admin status.'));
        renderUserTable();
    }
}

// ----- ACTION 1: TOGGLE ADMIN PRIVILEGES -----
async function toggleAdminRole(targetUid, currentlyAdmin) {
    initFirebaseRefs();
    const confirmMsg = currentlyAdmin
        ? T('admin.users.confirmRevoke', 'Are you sure you want to revoke Admin privileges from this user?')
        : T('admin.users.confirmPromote', 'Are you sure you want to grant Admin privileges to this user?');
    if (!confirm(confirmMsg)) return;

    const newRole = currentlyAdmin ? 'customer' : 'admin';
    await updateUserRole(targetUid, newRole);
}

// ----- ACTION 2: KICK / SUSPEND USER -----
async function toggleUserStatus(targetUid, currentlySuspended) {
    initFirebaseRefs();
    const confirmMsg = currentlySuspended
        ? T('admin.users.confirmReactivate', 'Are you sure you want to reactivate this user account?')
        : T('admin.users.confirmSuspend', 'Are you sure you want to suspend this user account?');
    if (!confirm(confirmMsg)) return;

    try {
        const userRef = doc(db, "users", targetUid);
        const newStatus = currentlySuspended ? "active" : "suspended";

        await updateDoc(userRef, { accountStatus: newStatus });

        const targetInCache = cachedUsers.find(u => u.uid === targetUid);
        if (targetInCache) targetInCache.accountStatus = newStatus;

        renderUserTable();

        if (window.showToast) {
            window.showToast(
                'info',
                T('admin.users.statusChanged', 'Account Status Changed'),
                T('admin.users.statusChangedMsg', 'User status changed to {status}.').replace('{status}', T('admin.users.status.' + newStatus, newStatus))
            );
        }
    } catch (err) {
        console.error("Failed to alter status:", err);
        window.showToast?.('error', T('admin.users.updateFailed', 'Update Failed'), T('admin.users.statusUpdateFailed', 'Permission denied or status update failed.'));
        renderUserTable();
    }
}

// EXPOSE REFRESH GLOBALLY
window.loadUsers = loadUsers;

// Delegated action handler (registered once globally so SPA remounts never duplicate listeners)
function handleActionClick(btn) {
    const action = btn.getAttribute('data-action');
    const uid = btn.getAttribute('data-uid');

    switch (action) {
        case 'toggle-admin':
            toggleAdminRole(uid, btn.getAttribute('data-is-admin') === 'true');
            break;
        case 'toggle-status':
            toggleUserStatus(uid, btn.getAttribute('data-is-suspended') === 'true');
            break;
        case 'filter-role':
            filterUserRole(btn.getAttribute('data-role'), btn);
            break;
        case 'refresh-users':
            loadUsers();
            break;
    }
}

window.__danahUserMgmtClickHandler = handleActionClick;

if (!window.__danahUserMgmtBound) {
    window.__danahUserMgmtBound = true;

    document.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        if (['toggle-admin', 'toggle-status', 'filter-role', 'refresh-users'].indexOf(action) === -1) return;
        window.__danahUserMgmtClickHandler?.(btn);
    });

    document.addEventListener('change', (e) => {
        const sel = e.target.closest('select[data-action="set-role"]');
        if (!sel) return;
        const uid = sel.getAttribute('data-uid');
        const previous = sel.getAttribute('data-current-role');
        const next = sel.value;
        if (!uid || !next || next === previous) return;
        const roleLabel = T(ROLE_KEYS[next] || ROLE_KEYS.customer, ROLE_LABELS[next] || next);
        const confirmMsg = T('admin.users.confirmRoleChange', 'Change this user role to {role}?').replace('{role}', roleLabel);
        if (!confirm(confirmMsg)) {
            sel.value = previous;
            return;
        }
        updateUserRole(uid, next);
    });
}

// INITIALIZATION LOGIC (works on hard load and SPA mount)
function initUserManagementModule() {
    initFirebaseRefs();

    // If guard already passed and user is loaded, load right away
    if (window.DanahFirebase?.auth?.currentUser) {
        loadUsers();
    } else {
        // Otherwise wait for the admin compartment to finish validation & uncloaking
        window.addEventListener('admin-auth-ready', loadUsers, { once: true });
    }

    const searchInput = document.getElementById('user-search-input');
    if (searchInput) {
        searchInput.addEventListener('input', renderUserTable);
    }

    // Re-apply active tab UI after SPA mount
    const activeBtn = document.querySelector(`#role-tabs .t-tab[data-role="${activeRoleFilter}"]`);
    if (activeBtn) {
        document.querySelectorAll('#role-tabs .t-tab').forEach(t => t.classList.remove('on'));
        activeBtn.classList.add('on');
    }

    renderUserTable();
}

if (typeof window.danahOnPageReady === 'function') {
    window.danahOnPageReady(initUserManagementModule);
} else {
    document.addEventListener('DOMContentLoaded', initUserManagementModule);
}

// Re-render dynamic rows when language switches
document.addEventListener('danah-lang-change', () => {
    if (document.getElementById('users-table-body')) {
        updateTabCounts();
        renderUserTable();
    }
});
