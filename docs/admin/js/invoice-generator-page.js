import { 
    collection, addDoc, serverTimestamp 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

function T(key, fallback) {
    if (typeof window.danahT === 'function') return window.danahT(key, fallback);
    return fallback !== undefined ? fallback : key;
}

function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Architecture: Centralized State Management
const InvoiceState = {
    clientName: '',
    clientEmail: '',
    issueDate: new Date().toISOString().split('T')[0],
    dueDate: '',
    taxRate: 16,
    discount: 0,
    items: [
        { id: Date.now().toString(), desc: '', qty: 1, price: 0 }
    ]
};

let DOM = null;

function cacheDom() {
    DOM = {
        inputs: {
            clientName: document.getElementById('inv-client-name'),
            clientEmail: document.getElementById('inv-client-email'),
            issueDate: document.getElementById('inv-date-issue'),
            dueDate: document.getElementById('inv-date-due'),
            taxRate: document.getElementById('inv-tax-rate'),
            discount: document.getElementById('inv-discount')
        },
        previews: {
            clientName: document.getElementById('prev-client-name'),
            clientEmail: document.getElementById('prev-client-email'),
            issueDate: document.getElementById('prev-date-issue'),
            dueDate: document.getElementById('prev-date-due'),
            itemsBody: document.getElementById('prev-items-body'),
            subtotal: document.getElementById('prev-subtotal'),
            discount: document.getElementById('prev-discount'),
            taxLabel: document.getElementById('prev-tax-label'),
            tax: document.getElementById('prev-tax'),
            total: document.getElementById('prev-total')
        },
        containers: {
            lineItems: document.getElementById('line-items-container')
        },
        buttons: {
            addItem: document.getElementById('btn-add-item'),
            saveInvoice: document.getElementById('btn-save-invoice')
        }
    };
}

// Initialize View
function init() {
    if (!document.getElementById('inv-client-name')) return;
    cacheDom();

    if (DOM.inputs.issueDate) {
        DOM.inputs.issueDate.value = InvoiceState.issueDate;
    }
    
    // Attach static event listeners
    Object.keys(DOM.inputs).forEach(key => {
        if (DOM.inputs[key]) {
            DOM.inputs[key].addEventListener('input', (e) => {
                InvoiceState[key] = e.target.value;
                renderPreview();
            });
        }
    });

    DOM.buttons.addItem?.addEventListener('click', handleAddItem);
    DOM.buttons.saveInvoice?.addEventListener('click', pushToFirestore);
    // In init(), bind the listener once to the container:
    DOM.containers.lineItems?.addEventListener('click', (e) => {
        const btn = e.target.closest('.btn-remove-item');
        if (btn) {
            removeItem(btn.dataset.id);
        }
    });
    
    renderBuilderItems();
    renderPreview();
}

// Builder Mutations
function handleAddItem() {
    InvoiceState.items.push({ id: Date.now().toString(), desc: '', qty: 1, price: 0 });
    renderBuilderItems();
    renderPreview();
}

function removeItem(id) {
    InvoiceState.items = InvoiceState.items.filter(item => item.id !== id);
    renderBuilderItems();
    renderPreview();
}

function updateItem(id, field, value) {
    const item = InvoiceState.items.find(i => i.id === id);
    if (item) item[field] = value;
    renderPreview();
}

// Render Logic: Builder Form
function renderBuilderItems() {
    if (!DOM || !DOM.containers.lineItems) return;
    DOM.containers.lineItems.innerHTML = '';
    
    InvoiceState.items.forEach((item) => {
        const div = document.createElement('div');
        div.className = 'line-item-input';
        div.innerHTML = `
            ${InvoiceState.items.length > 1 ? `<button type="button" class="btn-remove-item" data-id="${item.id}"><i class="fas fa-times"></i></button>` : ''}
            <div class="form-group" style="margin-bottom: 12px;">
                <label class="form-label">${esc(T('admin.invoice.builder.description', 'Description'))}</label>
                <input type="text" class="form-control item-desc" value="${esc(item.desc)}" placeholder="${esc(T('admin.invoice.builder.descPlaceholder', 'Flight ticket...'))}">
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">${esc(T('admin.invoice.builder.qty', 'Qty'))}</label>
                    <input type="number" class="form-control item-qty" value="${item.qty}" min="1">
                </div>
                <div class="form-group">
                    <label class="form-label">${esc(T('admin.invoice.builder.price', 'Price (SAR)'))}</label>
                    <input type="number" class="form-control item-price" value="${item.price}" min="0">
                </div>
            </div>
        `;

        // Bind dynamic inputs
        div.querySelector('.item-desc').addEventListener('input', (e) => updateItem(item.id, 'desc', e.target.value));
        div.querySelector('.item-qty').addEventListener('input', (e) => updateItem(item.id, 'qty', Number(e.target.value)));
        div.querySelector('.item-price').addEventListener('input', (e) => updateItem(item.id, 'price', Number(e.target.value)));

        DOM.containers.lineItems.appendChild(div);
    });
}

// Render Logic: Live Invoice Paper
function renderPreview() {
    if (!DOM || !DOM.previews.clientName) return;

    // Hydrate Meta
    DOM.previews.clientName.textContent = InvoiceState.clientName || T('admin.invoice.preview.clientName', 'Client Name');
    DOM.previews.clientEmail.textContent = InvoiceState.clientEmail || T('admin.invoice.preview.clientEmail', 'client@email.com');
    DOM.previews.issueDate.textContent = InvoiceState.issueDate || '--';
    DOM.previews.dueDate.textContent = InvoiceState.dueDate || '--';
    DOM.previews.taxLabel.textContent = InvoiceState.taxRate;

    // Hydrate Items & Math Physics
    let subtotal = 0;
    DOM.previews.itemsBody.innerHTML = '';
    
    InvoiceState.items.forEach(item => {
        const lineTotal = item.qty * item.price;
        subtotal += lineTotal;
        
        if(item.desc || item.price > 0) {
            DOM.previews.itemsBody.innerHTML += `
                <tr>
                    <td>${esc(item.desc || '-')}</td>
                    <td style="text-align: center;">${item.qty}</td>
                    <td style="text-align: right;">${item.price.toFixed(2)}</td>
                    <td style="text-align: right;">${lineTotal.toFixed(2)}</td>
                </tr>
            `;
        }
    });

    // Calculate Final Physics
    const discountAmount = Number(InvoiceState.discount) || 0;
    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const taxMultiplier = Number(InvoiceState.taxRate) / 100;
    const taxAmount = discountedSubtotal * taxMultiplier;
    const finalTotal = discountedSubtotal + taxAmount;

    // Render Totals
    DOM.previews.subtotal.textContent = `${subtotal.toFixed(2)} SAR`;
    DOM.previews.discount.textContent = `- ${discountAmount.toFixed(2)} SAR`;
    DOM.previews.tax.textContent = `${taxAmount.toFixed(2)} SAR`;
    DOM.previews.total.textContent = `${finalTotal.toFixed(2)} SAR`;
}

// -- FIREBASE INTEGRATION --
async function pushToFirestore() {
    const db = window.DanahFirebase?.db;
    const auth = window.DanahFirebase?.auth;

    if (!db) {
        console.error("Firestore database instance not ready.");
        alert(T('admin.invoice.dbOffline', 'System error: Database bridge offline.'));
        return;
    }

    DOM.buttons.saveInvoice.innerHTML = `<i class="fas fa-circle-notch fa-spin"></i> ${esc(T('admin.invoice.processing', 'Processing...'))}`;
    DOM.buttons.saveInvoice.disabled = true;

    const currentAdminUid = auth?.currentUser?.uid || 'system_admin';
    const currentAdminEmail = auth?.currentUser?.email || 'system@danahtravel.sa';

    const payload = {
        uid: currentAdminUid,                  // REQUIRED BY FIREWALL
        createdBy: currentAdminEmail,          // REQUIRED BY FIREWALL
        clientName: InvoiceState.clientName,
        clientEmail: InvoiceState.clientEmail,
        issueDate: InvoiceState.issueDate,
        dueDate: InvoiceState.dueDate,
        items: InvoiceState.items.map(i => ({ desc: i.desc, qty: i.qty, price: i.price, total: i.qty * i.price })),
        financials: {
            taxRate: Number(InvoiceState.taxRate),
            discount: Number(InvoiceState.discount),
            subtotal: parseFloat(DOM.previews.subtotal.textContent),
            totalDue: parseFloat(DOM.previews.total.textContent)
        },
        status: "draft",
        audit: {
            createdAt: serverTimestamp(),
            generatedBy: currentAdminUid
        }
    };

    try {
        const docRef = await addDoc(collection(db, "invoices"), payload);
        if (window.showToast) {
            window.showToast('success', T('admin.invoice.savedTitle', 'Invoice Generated'), T('admin.invoice.savedMsg', 'Invoice #{id} successfully saved.').replace('{id}', docRef.id));
        } else {
            alert(T('admin.invoice.alertSuccess', 'SUCCESS: Invoice {id} Generated & Saved.').replace('{id}', docRef.id));
        }
    } catch (e) {
        console.error("Firestore Write Error: ", e);
        if (window.showToast) {
            window.showToast('error', T('admin.invoice.saveFailedTitle', 'Save Failed'), T('admin.invoice.saveFailedMsg', 'Error saving invoice to database.'));
        } else {
            alert(T('admin.invoice.alertError', 'Error saving invoice. Check console log.'));
        }
    } finally {
        DOM.buttons.saveInvoice.innerHTML = `<i class="fas fa-cloud-upload-alt"></i> ${esc(T('admin.invoice.issueBtn', 'Issue Invoice'))}`;
        DOM.buttons.saveInvoice.disabled = false;
    }
}

if (typeof window.danahOnPageReady === 'function') {
    window.danahOnPageReady(init);
} else {
    document.addEventListener('DOMContentLoaded', init);
}

document.addEventListener('danah-lang-change', () => {
    if (!document.getElementById('line-items-container')) return;
    renderBuilderItems();
    renderPreview();
});
