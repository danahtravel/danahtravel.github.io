// payment-admin-page.js – Moyasar payment captures and the transaction ledger.
// Collection: payments
import {
  collection, getDocs, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db = null;
let paymentCache = [];
let currentFilter = 'all';

function initDb() {
    db = window.DanahFirebase?.db || null;
    return db;
}

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function T(key, fallback) {
    if (typeof window.danahT === 'function') return window.danahT(key, fallback);
    return fallback !== undefined ? fallback : key;
}

function statusBadge(status) {
    const s = String(status || '').toUpperCase();
    const map = { CAPTURED: 'good', PENDING: 'warn', FAILED: 'danger', AUTHORIZED: 'blue', REFUNDED: 'purple', PARTIALLY_REFUNDED: 'blue' };
    const label = T('admin.status.' + s.toLowerCase(), s || T('admin.status.unknown', 'UNKNOWN'));
    return `<span class="status-badge ${map[s] || 'gray'}">${esc(label)}</span>`;
}

function initPaymentTabs() {
    document.querySelectorAll('#payment-status-tabs .t-tab').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('#payment-status-tabs .t-tab').forEach((t) => t.classList.remove('on'));
            e.currentTarget.classList.add('on');
            currentFilter = e.currentTarget.dataset.status;
            renderPaymentsTable();
        });
    });
}

async function loadPaymentLedger() {
    const tbody = document.getElementById('payments-tbody');
    if (!tbody) return;
    if (!initDb()) return;

    try {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-5">${esc(T('admin.payments.loading', 'Scanning transaction ledger…'))}</td></tr>`;

        let snap;
        try {
            snap = await getDocs(query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(100)));
        } catch (orderedErr) {
            // Documents without createdAt still belong in the ledger.
            snap = await getDocs(query(collection(db, 'payments'), limit(100)));
        }

        paymentCache = [];
        let totalCapturedSAR = 0;
        let pendingCount = 0;

        snap.forEach((docSnap) => {
            const data = docSnap.data();
            paymentCache.push({ id: docSnap.id, ...data });

            if (data.status === 'CAPTURED') {
                totalCapturedSAR += parseFloat(data.amount) || 0;
            } else if (data.status === 'PENDING') {
                pendingCount += 1;
            }
        });

        const capturedEl = document.getElementById('kpi-captured-val');
        const pendingEl = document.getElementById('kpi-pending-count');
        const totalEl = document.getElementById('kpi-total-tx');
        if (capturedEl) capturedEl.textContent = `SAR ${totalCapturedSAR.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        if (pendingEl) pendingEl.textContent = pendingCount;
        if (totalEl) totalEl.textContent = paymentCache.length;

        renderPaymentsTable();
    } catch (err) {
        console.error('[Payments Engine] Failed to fetch ledger:', err);
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-5">${esc(T('admin.payments.error', 'Failed to fetch payment records from Firestore.'))}</td></tr>`;
    }
}

function renderPaymentsTable() {
    const tbody = document.getElementById('payments-tbody');
    if (!tbody) return;

    const filtered = paymentCache.filter((p) => {
        if (currentFilter === 'all') return true;
        return p.status === currentFilter;
    });

    if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-5 text-muted">${esc(T('admin.payments.empty', 'No transaction logs match the current filter.'))}</td></tr>`;
        return;
    }

    tbody.innerHTML = filtered.map((p) => {
        const dateStr = p.createdAt?.toDate ? p.createdAt.toDate().toLocaleString(T('admin.locale', 'en-US')) : T('admin.common.na', 'N/A');
        const reference = p.merchantOrderReference || p.invoiceId || p.id;
        const gatewayUrl = p.paymentUrl || p.invoiceUrl || '';

        return `
            <tr>
                <td>
                    <strong>${esc(reference)}</strong><br>
                    <small style="color:var(--text-muted);">ID: ${esc(p.id.substring(0, 12))}…</small>
                </td>
                <td><code style="font-size:.75rem;">${esc((p.uid || T('admin.common.na', 'N/A')).substring(0, 10))}…</code></td>
                <td><strong>${esc(p.currency || 'SAR')} ${(parseFloat(p.amount) || 0).toFixed(2)}</strong></td>
                <td>${statusBadge(p.status)}</td>
                <td><small>${esc(dateStr)}</small></td>
                <td class="text-end">
                    <div class="row-actions" style="justify-content:flex-end;opacity:1;">
                        ${gatewayUrl ? `<a href="${esc(gatewayUrl)}" target="_blank" rel="noopener" class="ra-btn view" title="${esc(T('admin.payments.openInvoice', 'Open payment invoice'))}" aria-label="${esc(T('admin.payments.openInvoice', 'Open payment invoice'))}"><i class="fas fa-external-link-alt"></i></a>` : ''}
                    </div>
                </td>
            </tr>`;
    }).join('');
}

function bootstrap() {
    initPaymentTabs();

    const refreshBtn = document.getElementById('btn-refresh-payments');
    if (refreshBtn) refreshBtn.addEventListener('click', loadPaymentLedger);

    if (initDb()) {
        loadPaymentLedger();
    } else {
        window.addEventListener('admin-auth-ready', loadPaymentLedger, { once: true });
    }
}

// Works both on a hard load and after an SPA canvas swap.
if (typeof window.danahOnPageReady === 'function') {
    window.danahOnPageReady(bootstrap);
} else {
    document.addEventListener('DOMContentLoaded', bootstrap);
}

document.addEventListener('danah-lang-change', () => {
    if (document.getElementById('payments-tbody')) renderPaymentsTable();
});
