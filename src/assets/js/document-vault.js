import { getFirestore, collection, addDoc, query, where, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";
import { getStorage, ref, uploadBytesResumable, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js";

document.addEventListener('DOMContentLoaded', () => {
    window.addEventListener('danah-ready', (e) => {
        const user = e.detail.user;
        if (!user) return; // Must be authenticated

        const db = window.DanahFirebase.db;
        const storage = getStorage(window.DanahFirebase.firebaseApp);
        
        const uploadForm = document.getElementById('doc-upload-form');
        const fileInput = document.getElementById('doc-file-input');
        const typeSelect = document.getElementById('doc-type-select');
        const progressContainer = document.getElementById('upload-progress-container');
        const progressBar = document.getElementById('upload-progress-bar');
        const btnUpload = document.getElementById('btn-upload-doc');
        const grid = document.getElementById('user-documents-grid');

        // 1. Listen for user's existing documents in Firestore
        if (grid) {
            const q = query(collection(db, "user_documents"), where("uid", "==", user.uid));
            onSnapshot(q, (snapshot) => {
                if (snapshot.empty) {
                    grid.innerHTML = '<div class="col-12 text-center text-muted small py-3"><i class="fas fa-folder-open fa-2x mb-2 opacity-50"></i><br>No documents uploaded yet.</div>';
                    return;
                }
                let html = '';
                snapshot.forEach(doc => {
                    const data = doc.data();
                    const icon = data.type === 'passport' ? 'fa-passport' : (data.type === 'visa' ? 'fa-file-signature' : 'fa-id-card');
                    html += `
                        <div class="col-md-6 col-lg-4">
                            <div class="card-base p-3 d-flex align-items-center gap-3">
                                <div style="width: 40px; height: 40px; border-radius: 8px; background: rgba(59,130,246,0.1); color: var(--blue); display: flex; align-items: center; justify-content: center; font-size: 1.2rem;">
                                    <i class="fas ${icon}"></i>
                                </div>
                                <div class="flex-grow-1 min-w-0">
                                    <div class="fw-bold text-truncate" style="font-size: 0.85rem;">${data.name}</div>
                                    <div class="text-muted" style="font-size: 0.7rem;">Verified & Encrypted</div>
                                </div>
                                <a href="${data.url}" target="_blank" class="btn-outline px-2 py-1" style="font-size: 0.75rem;"><i class="fas fa-eye"></i></a>
                            </div>
                        </div>`;
                });
                grid.innerHTML = html;
            });
        }

        // 2. Handle File Upload
        if (uploadForm) {
            uploadForm.addEventListener('submit', (e) => {
                e.preventDefault();
                const file = fileInput.files[0];
                const type = typeSelect.value;
                
                if (!file || !type) return;

                // Match the exact path in your storage.rules
                const safeName = file.name.replace(/[^a-zA-Z0-9.]/g, '_');
                const storagePath = `secure_vault/credentials/${user.uid}/${Date.now()}_${safeName}`;
                const storageRef = ref(storage, storagePath);

                const originalBtnText = btnUpload.innerHTML;
                btnUpload.disabled = true;
                progressContainer.classList.remove('d-none');
                progressBar.style.width = '0%';

                const uploadTask = uploadBytesResumable(storageRef, file);

                uploadTask.on('state_changed', 
                    (snapshot) => {
                        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                        progressBar.style.width = progress + '%';
                    }, 
                    (error) => {
                        console.error("Upload failed", error);
                        alert("Upload failed. File must be under 10MB (PDF/Images only).");
                        resetForm();
                    }, 
                    async () => {
                        // Success: Get URL and save to Firestore
                        const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
                        await addDoc(collection(db, "user_documents"), {
                            uid: user.uid,
                            type: type,
                            name: file.name,
                            url: downloadURL,
                            storagePath: storagePath,
                            uploadedAt: serverTimestamp()
                        });
                        alert("Document secured in the vault.");
                        resetForm();
                    }
                );

                function resetForm() {
                    uploadForm.reset();
                    btnUpload.disabled = false;
                    btnUpload.innerHTML = originalBtnText;
                    setTimeout(() => { progressContainer.classList.add('d-none'); }, 1000);
                }
            });
        }
    });
});