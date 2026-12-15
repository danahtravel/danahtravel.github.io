import { 
    collection, addDoc, serverTimestamp 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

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

// DOM Caching
const DOM = {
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

// Initialize View
function init() {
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
	DOM.containers.lineItems.addEventListener('click', (e) => {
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
    if (!DOM.containers.lineItems) return;
    DOM.containers.lineItems.innerHTML = '';
    
    InvoiceState.items.forEach((item) => {
        const div = document.createElement('div');
        div.className = 'line-item-input';
        div.innerHTML = `
            ${InvoiceState.items.length > 1 ? `<button type="button" class="btn-remove-item" data-id="${item.id}"><i class="fas fa-times"></i></button>` : ''}
            <div class="form-group" style="margin-bottom: 12px;">
                <label class="form-label">Description</label>
                <input type="text" class="form-control item-desc" value="${item.desc}" placeholder="Flight ticket...">
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label class="form-label">Qty</label>
                    <input type="number" class="form-control item-qty" value="${item.qty}" min="1">
                </div>
                <div class="form-group">
                    <label class="form-label">Price (SAR)</label>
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
    if (!DOM.previews.clientName) return;

    // Hydrate Meta
    DOM.previews.clientName.textContent = InvoiceState.clientName || 'Client Name';
    DOM.previews.clientEmail.textContent = InvoiceState.clientEmail || 'client@email.com';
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
                    <td>${item.desc || '-'}</td>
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
        alert("System error: Database bridge offline.");
        return;
    }

    DOM.buttons.saveInvoice.innerHTML = `<i class="fas fa-circle-notch fa-spin"></i> Processing...`;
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
            window.showToast('success', 'Invoice Generated', `Invoice #${docRef.id} successfully saved.`);
        } else {
            alert(`SUCCESS: Invoice ${docRef.id} Generated & Saved.`);
        }
    } catch (e) {
        console.error("Firestore Write Error: ", e);
        if (window.showToast) {
            window.showToast('danger', 'Save Failed', 'Error saving invoice to database.');
        } else {
            alert("Error saving invoice. Check console log.");
        }
    } finally {
        DOM.buttons.saveInvoice.innerHTML = `<i class="fas fa-cloud-upload-alt"></i> Issue Invoice`;
        DOM.buttons.saveInvoice.disabled = false;
    }
}

// Global scope bindings for inline event handlers - REMOVED


// Boot
init();