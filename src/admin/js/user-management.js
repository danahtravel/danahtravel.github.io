import { collection, getDocs, doc, updateDoc, query } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db, auth;

function initFirebaseRefs() {
    if (window.DanahFirebase) {
        db = window.DanahFirebase.db;
        auth = window.DanahFirebase.auth;
    }
}

let cachedUsers = [];
let activeRoleFilter = 'all';

// ----- FETCH ALL USERS FROM FIRESTORE -----
async function loadUsers() {
    initFirebaseRefs();

    if (!db || !auth || !auth.currentUser) {
        console.warn("Auth session initializing, deferring user directory load...");
        return;
    }

    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    try {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4">Fetching directory...</td></tr>';
        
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
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">Error loading users. Ensure Admin permissions are granted.</td></tr>`;
    }
}

// ----- UPDATE TAB COUNTS -----
function updateTabCounts() {
    const total = cachedUsers.length;
    const admins = cachedUsers.filter(u => u.role === 'admin').length;
    const users = total - admins;

    const countAll = document.getElementById('count-all');
    const countAdmin = document.getElementById('count-admin');
    const countUser = document.getElementById('count-user');

    if (countAll) countAll.textContent = total;
    if (countAdmin) countAdmin.textContent = admins;
    if (countUser) countUser.textContent = users;
}

// ----- RENDER USER TABLE -----
function renderUserTable() {
    initFirebaseRefs();
    const tbody = document.getElementById('users-table-body');
    if (!tbody) return;

    const searchVal = document.getElementById('user-search-input')?.value.toLowerCase() || '';
    const currentAdminUid = auth?.currentUser?.uid;

    let filtered = cachedUsers.filter(user => {
        const matchesRole = activeRoleFilter === 'all' || 
                            (activeRoleFilter === 'admin' && user.role === 'admin') ||
                            (activeRoleFilter === 'user' && user.role !== 'admin');
        
        const searchTarget = `${user.fullName || ''} ${user.email || ''} ${user.uid}`.toLowerCase();
        const matchesSearch = !searchVal || searchTarget.includes(searchVal);

        return matchesRole && matchesSearch;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted">No users found matching filter.</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map(user => {
        const isAdmin = user.role === 'admin';
        const isSuspended = user.accountStatus === 'suspended';
        const isSelf = user.uid === currentAdminUid;

        const roleBadge = isAdmin 
            ? '<span class="status-badge purple"><i class="fas fa-shield-halved me-1"></i> Admin</span>' 
            : '<span class="status-badge blue"><i class="fas fa-user me-1"></i> Client</span>';

        const statusBadge = isSuspended
            ? '<span class="status-badge danger">Suspended</span>'
            : '<span class="status-badge good">Active</span>';

        const createdAt = user.createdAt?.toDate 
            ? user.createdAt.toDate().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : '—';

        return `
            <tr>
                <td class="client-cell">
                    <div class="name">${user.fullName || user.displayName || 'Unnamed User'} ${isSelf ? '<small class="text-muted">(You)</small>' : ''}</div>
                    <div class="email">${user.email || 'No email attached'}</div>
                </td>
                <td>${roleBadge}</td>
                <td>${statusBadge}</td>
                <td><code style="font-size:.75rem;color:var(--text-muted);">${user.uid}</code></td>
                <td style="font-size:.8rem;color:var(--text-muted);">${createdAt}</td>
                <td class="text-end">
                    <div class="row-actions" style="justify-content: flex-end;">
                        ${!isSelf ? `
                            <button class="ra-btn ${isAdmin ? 'warn' : 'approve'}" 
                                    title="${isAdmin ? 'Revoke Admin Role' : 'Promote to Admin'}"
                                    data-action="toggle-admin" 
                                    data-uid="${user.uid}"
                                    data-is-admin="${isAdmin}">
                                <i class="fas ${isAdmin ? 'fa-user-minus' : 'fa-user-shield'}"></i>
                            </button>

                            <button class="ra-btn delete" 
                                    title="${isSuspended ? 'Reactivate User' : 'Suspend Account'}"
                                    data-action="toggle-status" 
                                    data-uid="${user.uid}"
                                    data-is-suspended="${isSuspended}">
                                <i class="fas ${isSuspended ? 'fa-user-check' : 'fa-user-slash'}"></i>
                            </button>
                        ` : `<span class="text-muted" style="font-size:.75rem;padding:0 8px;">Active Session</span>`}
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
    btn.classList.add('on');
    renderUserTable();
}

// ----- ACTION 1: TOGGLE ADMIN PRIVILEGES -----
async function toggleAdminRole(targetUid, currentlyAdmin) {
    initFirebaseRefs();
    const actionText = currentlyAdmin ? "revoke Admin privileges from" : "grant Admin privileges to";
    if (!confirm(`Are you sure you want to ${actionText} this user?`)) return;

    try {
        const userRef = doc(db, "users", targetUid);
        const newRole = currentlyAdmin ? "user" : "admin";
        await updateDoc(userRef, { role: newRole });
        
        const targetInCache = cachedUsers.find(u => u.uid === targetUid);
        if (targetInCache) targetInCache.role = newRole;

        updateTabCounts();
        renderUserTable();

        if (window.showToast) {
            window.showToast('success', 'Role Updated', `User is now assigned as ${newRole}.`);
        }
    } catch (err) {
        console.error("Failed to alter role:", err);
        alert("Permission denied or update failed. Verify your admin status.");
    }
}

// ----- ACTION 2: KICK / SUSPEND USER -----
async function toggleUserStatus(targetUid, currentlySuspended) {
    initFirebaseRefs();
    const actionText = currentlySuspended ? "reactivate" : "suspend";
    if (!confirm(`Are you sure you want to ${actionText} this user account?`)) return;

    try {
        const userRef = doc(db, "users", targetUid);
        const newStatus = currentlySuspended ? "active" : "suspended";
        
        await updateDoc(userRef, { accountStatus: newStatus });
        
        const targetInCache = cachedUsers.find(u => u.uid === targetUid);
        if (targetInCache) targetInCache.accountStatus = newStatus;

        renderUserTable();

        if (window.showToast) {
            window.showToast('info', 'Account Status Changed', `User status changed to ${newStatus}.`);
        }
    } catch (err) {
        console.error("Failed to alter status:", err);
        alert("Permission denied or status update failed.");
    }
}

// EXPOSE REFRESH GLOBALLY
window.loadUsers = loadUsers;

// INITIALIZATION LOGIC (Listens to guard.js authorization event)
function initUserManagementModule() {
    initFirebaseRefs();
    
    // If guard already passed and user is loaded, load right away
    if (window.DanahFirebase?.auth?.currentUser) {
        loadUsers();
    } else {
        // Otherwise wait for the admin compartment to finish validation & uncloaking
        window.addEventListener('admin-auth-ready', loadUsers);
    }
    
    document.getElementById('user-search-input')?.addEventListener('input', renderUserTable);

    document.body.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;

        const action = btn.getAttribute('data-action');
        const uid = btn.getAttribute('data-uid');

        switch (action) {
            case 'toggle-admin':
                const isAdmin = btn.getAttribute('data-is-admin') === 'true';
                toggleAdminRole(uid, isAdmin);
                break;

            case 'toggle-status':
                const isSuspended = btn.getAttribute('data-is-suspended') === 'true';
                toggleUserStatus(uid, isSuspended);
                break;

            case 'filter-role':
                const role = btn.getAttribute('data-role');
                filterUserRole(role, btn);
                break;

            case 'refresh-users':
                loadUsers();
                break;
        }
    });
}

document.addEventListener('DOMContentLoaded', initUserManagementModule);