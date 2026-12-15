import { collection, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', () => {
    window.addEventListener('danah-ready', () => {
        const db = window.DanahFirebase.db;
        const form = document.getElementById('career-application-form');

        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const btn = form.querySelector('button[type="submit"]');
                const originalText = btn.innerHTML;
                btn.disabled = true;
                btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Transmitting...';

                try {
                    await addDoc(collection(db, "hr_applications"), {
                        fullName: document.getElementById('app-name').value,
                        email: document.getElementById('app-email').value,
                        phone: document.getElementById('app-phone').value,
                        position: document.getElementById('app-position').value,
                        portfolioUrl: document.getElementById('app-portfolio').value || null,
                        status: 'under_review',
                        submittedAt: serverTimestamp()
                    });

                    form.reset();
                    if (window.showToast) window.showToast('success', 'Application Received', 'HR will contact you shortly.');
                    else alert('Application submitted successfully.');
                } catch (error) {
                    console.error("Submission failed", error);
                    if (window.showToast) window.showToast('error', 'Error', 'Submission failed.');
                } finally {
                    btn.disabled = false;
                    btn.innerHTML = originalText;
                }
            });
        }
    });
});