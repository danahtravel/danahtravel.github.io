// cms-content-page.js – Bilingual CMS for public site content.
// Collection: cms_content  (type: banner | destination | faq | guide)
import {
  collection, getDocs, query, orderBy, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'cms_content';
const TYPES = ['banner', 'destination', 'faq', 'guide'];

let db = null;
let entries = [];
let typeFilter = 'all';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function initDb() {
  db = window.DanahFirebase?.db || null;
  return db;
}

function normalize(id, data) {
  return {
    id,
    type: TYPES.includes(String(data.type).toLowerCase()) ? String(data.type).toLowerCase() : 'banner',
    slug: data.slug || data.key || '',
    titleEn: data.titleEn || data.title_en || data.title || '',
    titleAr: data.titleAr || data.title_ar || '',
    bodyEn: data.bodyEn || data.body_en || data.body || '',
    bodyAr: data.bodyAr || data.body_ar || '',
    image: data.image || data.imageUrl || '',
    status: String(data.status || 'draft').toLowerCase()
  };
}

function typeBadge(type) {
  const map = { banner: 'blue', destination: 'purple', faq: 'gray', guide: 'warn' };
  return `<span class="status-badge ${map[type] || 'gray'}">${esc(type)}</span>`;
}

function statusBadge(status) {
  return `<span class="status-badge ${status === 'published' ? 'good' : 'warn'}">${esc(status)}</span>`;
}

function render() {
  const tbody = document.getElementById('cms-tbody');
  if (!tbody) return;

  const filtered = entries.filter((e) => typeFilter === 'all' || e.type === typeFilter);

  document.getElementById('cms-kpi-total').textContent = entries.length;
  document.getElementById('cms-kpi-published').textContent =
    entries.filter((e) => e.status === 'published').length;
  document.getElementById('cms-kpi-draft').textContent =
    entries.filter((e) => e.status === 'draft').length;
  document.getElementById('cms-kpi-missing-ar').textContent =
    entries.filter((e) => !e.titleAr.trim() || !e.bodyAr.trim()).length;

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center py-5" data-i18n="admin.cms.empty">No content entries yet.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((e) => `
    <tr>
      <td>${typeBadge(e.type)}</td>
      <td>
        <strong style="color:var(--text-h);">${esc(e.titleEn || '—')}</strong>
        <div style="font-size:.75rem;color:var(--text-muted);">${esc(e.slug || '—')}</div>
      </td>
      <td dir="rtl" style="text-align:start;">${esc(e.titleAr || '—')}</td>
      <td>${statusBadge(e.status)}</td>
      <td>
        <div class="row-actions" style="opacity:1;">
          <button class="ra-btn view" data-edit="${esc(e.id)}" title="Edit">
            <i class="fas fa-pen"></i>
          </button>
          <button class="ra-btn ${e.status === 'published' ? 'delete' : 'approve'}" data-toggle="${esc(e.id)}" title="Toggle status">
            <i class="fas fa-power-off"></i>
          </button>
          <button class="ra-btn delete" data-delete="${esc(e.id)}" title="Delete">
            <i class="fas fa-trash"></i>
          </button>
        </div>
      </td>
    </tr>`).join('');
}

async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('updatedAt', 'desc')));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, COLLECTION));
    }
    entries = [];
    snap.forEach((d) => entries.push(normalize(d.id, d.data())));
    render();
  } catch (err) {
    console.error('[CMS] load failed:', err);
    const tbody = document.getElementById('cms-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="5" class="text-center py-5 text-danger">Could not load CMS content.</td></tr>';
  }
}

function showEditor(entry) {
  const card = document.getElementById('cms-editor-card');
  if (card) card.style.display = '';

  document.getElementById('cms-edit-id').value = entry ? entry.id : '';
  document.getElementById('cms-type').value = entry ? entry.type : 'banner';
  document.getElementById('cms-slug').value = entry ? entry.slug : '';
  document.getElementById('cms-image').value = entry ? entry.image : '';
  document.getElementById('cms-status').value = entry ? entry.status : 'draft';
  document.getElementById('cms-title-en').value = entry ? entry.titleEn : '';
  document.getElementById('cms-title-ar').value = entry ? entry.titleAr : '';
  document.getElementById('cms-body-en').value = entry ? entry.bodyEn : '';
  document.getElementById('cms-body-ar').value = entry ? entry.bodyAr : '';

  document.getElementById('cms-title-en')?.focus();
}

function hideEditor() {
  const card = document.getElementById('cms-editor-card');
  if (card) card.style.display = 'none';
  const form = document.getElementById('cms-form');
  if (form) form.reset();
  const idEl = document.getElementById('cms-edit-id');
  if (idEl) idEl.value = '';
}

async function saveEntry(event) {
  event.preventDefault();
  if (!db) return;

  const editId = document.getElementById('cms-edit-id').value;
  const titleEn = document.getElementById('cms-title-en').value.trim();

  if (!titleEn) {
    window.showToast?.('warn', 'Missing title', 'An English title is required.');
    return;
  }

  const payload = {
    type: document.getElementById('cms-type').value,
    slug: document.getElementById('cms-slug').value.trim(),
    image: document.getElementById('cms-image').value.trim(),
    status: document.getElementById('cms-status').value,
    titleEn,
    titleAr: document.getElementById('cms-title-ar').value.trim(),
    bodyEn: document.getElementById('cms-body-en').value.trim(),
    bodyAr: document.getElementById('cms-body-ar').value.trim(),
    updatedAt: serverTimestamp()
  };

  try {
    if (editId) {
      await updateDoc(doc(db, COLLECTION, editId), payload);
      window.showToast?.('success', 'Entry updated', titleEn);
    } else {
      await addDoc(collection(db, COLLECTION), {
        ...payload,
        createdAt: serverTimestamp()
      });
      window.showToast?.('success', 'Entry created', titleEn);
    }
    hideEditor();
    await load();
  } catch (err) {
    console.error('[CMS] save failed:', err);
    window.showToast?.('error', 'Save failed', 'Could not write the content entry.');
  }
}

async function toggleStatus(id) {
  if (!db) return;
  const entry = entries.find((e) => e.id === id);
  if (!entry) return;

  try {
    await updateDoc(doc(db, COLLECTION, id), {
      status: entry.status === 'published' ? 'draft' : 'published',
      updatedAt: serverTimestamp()
    });
    await load();
    window.showToast?.('success', 'Status updated',
      `${entry.titleEn} → ${entry.status === 'published' ? 'draft' : 'published'}`);
  } catch (err) {
    console.error('[CMS] toggle failed:', err);
    window.showToast?.('error', 'Update failed', 'Could not change the entry status.');
  }
}

async function removeEntry(id) {
  if (!db) return;
  try {
    await deleteDoc(doc(db, COLLECTION, id));
    await load();
    window.showToast?.('success', 'Entry deleted', 'Removed from CMS content.');
  } catch (err) {
    console.error('[CMS] delete failed:', err);
    window.showToast?.('error', 'Delete failed', 'Could not remove the entry.');
  }
}

window.cmsSetFilter = function (btn, filter) {
  typeFilter = filter;
  document.querySelectorAll('#cms-tabs .t-tab').forEach((t) => t.classList.remove('on'));
  btn.classList.add('on');
  render();
};

function bootstrap() {
  const form = document.getElementById('cms-form');
  if (form) form.addEventListener('submit', saveEntry);

  const newBtn = document.getElementById('cms-new');
  if (newBtn) newBtn.addEventListener('click', () => showEditor(null));

  const cancel = document.getElementById('cms-cancel');
  if (cancel) cancel.addEventListener('click', hideEditor);

  const refresh = document.getElementById('cms-refresh');
  if (refresh) refresh.addEventListener('click', load);

  const tbody = document.getElementById('cms-tbody');
  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const edit = e.target.closest('[data-edit]');
      if (edit) {
        const entry = entries.find((x) => x.id === edit.dataset.edit);
        if (entry) showEditor(entry);
        return;
      }
      const toggle = e.target.closest('[data-toggle]');
      if (toggle) { toggleStatus(toggle.dataset.toggle); return; }
      const del = e.target.closest('[data-delete]');
      if (del) removeEntry(del.dataset.delete);
    });
  }

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
}

if (typeof window.danahOnPageReady === 'function') {
  window.danahOnPageReady(bootstrap);
} else {
  document.addEventListener('DOMContentLoaded', bootstrap);
}
