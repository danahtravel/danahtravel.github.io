import { 
  getStorage, ref, uploadBytes, getDownloadURL 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-storage.js";
import { 
  doc, getDoc, setDoc, updateDoc, serverTimestamp, arrayUnion, arrayRemove 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db;
let storage;
const DOC_ID = 'main';

function T(key, fallback) {
  if (typeof window.danahT === 'function') return window.danahT(key, fallback);
  return fallback !== undefined ? fallback : key;
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function initCredsRefs() {
  db = window.DanahFirebase?.db;
  if (window.DanahFirebase?.app) {
    try { storage = getStorage(window.DanahFirebase.app); } catch (_) {}
  }
}

// ----- Load credentials (Upgraded to Card Grid) -----
async function loadCredentials() {
  const grid = document.getElementById('credentials-grid');
  if (!grid) return;
  initCredsRefs();
  if (!db) return;

  try {
    const docRef = doc(db, 'credentials_display', DOC_ID);
    const snap = await getDoc(docRef);
    let items = [];

    if (snap.exists()) {
      items = snap.data().items || [];
    }

    if (items.length === 0) {
      grid.innerHTML = `
        <div class="col-12 text-center py-5 card-base">
          <div style="width: 64px; height: 64px; background: #f1f5f9; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 1rem;">
            <i class="fas fa-folder-open text-muted fs-4"></i>
          </div>
          <h5 class="text-muted">${esc(T('admin.credentials.emptyTitle', 'No credentials uploaded yet'))}</h5>
          <p class="text-muted text-sm">${esc(T('admin.credentials.emptyDesc', 'Click "Add Credential" to upload licenses or documents.'))}</p>
        </div>`;
      return;
    }

    // Generate sleek document cards
    grid.innerHTML = items.map((item, index) => {
      const isImage = /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(item.url || item.name);

      const previewArea = isImage 
        ? `<div style="height: 140px; width: 100%; background: url('${esc(item.url)}') center/cover; border-bottom: 1px solid var(--border-color);"></div>`
        : `<div style="height: 140px; width: 100%; display:flex; align-items:center; justify-content:center; background: #f8fafc; border-bottom: 1px solid var(--border-color);">
             <i class="fas fa-file-pdf fa-3x" style="color: #ef4444;"></i>
           </div>`;

      const typeLabel = item.type || T(isImage ? 'admin.credentials.typeImage' : 'admin.credentials.typeDocument', isImage ? 'Image' : 'Document');

      return `
        <div class="col-12 col-sm-6 col-md-4 col-lg-3">
          <div class="card-base h-100 overflow-hidden" style="padding: 0; transition: transform 0.2s; cursor: pointer;" onmouseover="this.style.transform='translateY(-4px)'" onmouseout="this.style.transform='translateY(0)'">
            ${previewArea}
            <div style="padding: 16px;">
              <h6 style="margin: 0 0 4px 0; font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${esc(item.name)}">${esc(item.name)}</h6>
              <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px;">
                ${esc(typeLabel)}
              </div>
              <div class="d-flex justify-content-between gap-2">
                <a href="${esc(item.url)}" target="_blank" class="btn-outline flex-grow-1 text-center" style="padding: 6px; font-size: 0.8rem; text-decoration: none;">
                  <i class="fas fa-external-link-alt"></i> ${esc(T('admin.credentials.view', 'View'))}
                </a>
                <button class="btn-outline text-danger btn-del-cred" data-index="${index}" data-name="${esc(item.name)}" title="${esc(T('admin.action.delete', 'Delete'))}" aria-label="${esc(T('admin.action.delete', 'Delete'))}" style="padding: 6px; border-color: #fee2e2; background: #fef2f2;">
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    // Re-bind Delete listeners to the new card buttons
    document.querySelectorAll('.btn-del-cred').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        // Stop the click from triggering the card hover/view if added later
        e.stopPropagation(); 
        const index = parseInt(btn.currentTarget.dataset.index);
        const name = btn.currentTarget.dataset.name;
        if (!confirm(T('admin.credentials.confirmDelete', 'Delete credential: "{name}"? This cannot be undone.').replace('{name}', name))) return;

        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; // Loading state on button
        await deleteCredential(index);
        loadCredentials();
      });
    });

  } catch (err) {
    console.error(err);
    grid.innerHTML = `<div class="col-12 text-center text-danger py-4 card-base">${esc(T('admin.credentials.loadError', 'Failed to load credentials from server.'))}</div>`;
  }
}

// ----- Delete credential by index -----
async function deleteCredential(index) {
  const docRef = doc(db, 'credentials_display', DOC_ID);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return;
  const current = snap.data().items || [];
  const removed = current[index];
  if (!removed) return;
  // Remove from array
  await updateDoc(docRef, { items: arrayRemove(removed) });
}

function initCredentialsManager() {
  const addBtn = document.getElementById('btn-add-credential');
  const cancelBtn = document.getElementById('btn-cancel-credential');
  const form = document.getElementById('credential-form');
  if (!addBtn && !form) return;

  initCredsRefs();

  addBtn?.addEventListener('click', () => {
    form?.reset();
    document.getElementById('cred-edit-id').value = '';
    document.getElementById('credential-form-title').textContent = T('admin.credentials.formTitle', 'Add Credential');
    document.getElementById('credential-form-card').style.display = 'block';
  });

  cancelBtn?.addEventListener('click', () => {
    document.getElementById('credential-form-card').style.display = 'none';
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    initCredsRefs();
    const name = document.getElementById('cred-name').value.trim();
    const fileInput = document.getElementById('cred-file');
    const file = fileInput.files[0];
    if (!name || !file) return;

    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${esc(T('admin.credentials.uploading', 'Uploading...'))}`;

    try {
      if (!storage) throw new Error('storage_unavailable');
      // Upload to Storage
      const storageRef = ref(storage, `credentials_display/${DOC_ID}/${Date.now()}_${file.name}`);
      const snapshot = await uploadBytes(storageRef, file);
      const url = await getDownloadURL(snapshot.ref);

      // Add to Firestore
      const newItem = { id: Date.now().toString(), name, url, type: file.type };
      const docRef = doc(db, 'credentials_display', DOC_ID);
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        await setDoc(docRef, { items: [newItem], updatedAt: serverTimestamp() });
      } else {
        await updateDoc(docRef, { items: arrayUnion(newItem), updatedAt: serverTimestamp() });
      }

      document.getElementById('credential-form-card').style.display = 'none';
      loadCredentials();
    } catch (err) {
      console.error('Upload error:', err);
      alert(T('admin.credentials.uploadError', 'Failed to upload credential.'));
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fas fa-save me-1"></i> ${esc(T('admin.credentials.save', 'Save'))}`;
    }
  });

  // ----- Initial load -----
  loadCredentials();
}

if (typeof window.danahOnPageReady === 'function') {
  window.danahOnPageReady(initCredentialsManager);
} else {
  document.addEventListener('DOMContentLoaded', initCredentialsManager);
}

document.addEventListener('danah-lang-change', () => {
  if (document.getElementById('credentials-grid')) loadCredentials();
});
