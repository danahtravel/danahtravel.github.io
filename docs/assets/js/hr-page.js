import { collection, query, orderBy, onSnapshot, doc, updateDoc } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', () => {
    window.addEventListener('danah-ready', async (e) => {
        if (!e.detail.user) return window.location.href = '/login.html';

        const role = await window.DanahAPI.getUserRole(e.detail.user.uid);
        if (role !== 'admin' && role !== 'hr') {
            document.body.innerHTML = '<h1 style="text-align:center; padding: 50px;">Access Denied. HR Clearance Required.</h1>';
            return;
        }

        const db = window.DanahFirebase.db;
        const tbody = document.getElementById('hr-applications-tbody');

        if (tbody) {
            const q = query(collection(db, "hr_applications"), orderBy("submittedAt", "desc"));
            onSnapshot(q, (snapshot) => {
                if (snapshot.empty) {
                    tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4">No pending applications.</td></tr>';
                    return;
                }
                
                let html = '';
                snapshot.forEach(d => {
                    const app = { id: d.id, ...d.data() };
                    html += `
                        <tr>
                            <td>${app.fullName}</td>
                            <td>${app.position}</td>
                            <td><a href="mailto:${app.email}">${app.email}</a></td>
                            <td>${app.portfolioUrl ? `<a href="${app.portfolioUrl}" target="_blank">View Link</a>` : 'N/A'}</td>
                            <td><span class="badge bg-${app.status === 'under_review' ? 'warning' : 'success'}">${app.status.replace('_', ' ').toUpperCase()}</span></td>
                            <td>
                                <button class="btn btn-sm btn-outline-success" onclick="updateAppStatus('${app.id}', 'shortlisted')"><i class="fas fa-check"></i></button>
                                <button class="btn btn-sm btn-outline-danger" onclick="updateAppStatus('${app.id}', 'rejected')"><i class="fas fa-times"></i></button>
                            </td>
                        </tr>
                    `;
                });
                tbody.innerHTML = html;
            });
        }

        // Expose update function to window for the inline HTML onclick handlers
        window.updateAppStatus = async (docId, newStatus) => {
            if (!confirm(`Mark this application as ${newStatus}?`)) return;
            try {
                await updateDoc(doc(db, "hr_applications", docId), { status: newStatus });
            } catch (error) {
                console.error("Update failed", error);
                alert("Failed to update status.");
            }
        };
    });
});