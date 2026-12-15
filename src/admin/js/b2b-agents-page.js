// b2b-agents-page.js – Sub-agent and corporate partner accounts.
// Collection: b2b_agents  (credit limits, wallet balances, commission tiers)
import {
  collection, getDocs, query, orderBy, addDoc, updateDoc, doc, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'b2b_agents';

// Commission tiers are fixed here; the tier string is what gets stored.
const TIER_RATE = { silver: 3, gold: 5, platinum: 7 };

let db = null;
let agents = [];
let typeFilter = 'all';
let activeAgentId = null;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const money = (n) => (window.formatSAR ? window.formatSAR(n) : `SAR ${Number(n || 0).toLocaleString()}`);

function initDb() {
  db = window.DanahFirebase?.db || null;
  return db;
}

function normalize(id, data) {
  const tier = String(data.tier || data.commissionTier || 'silver').toLowerCase();
  return {
    id,
    name: data.name || data.accountName || 'Unnamed account',
    type: String(data.type || 'sub-agent').toLowerCase(),
    tier: TIER_RATE[tier] ? tier : 'silver',
    creditLimit: Number(data.creditLimit ?? 0) || 0,
    wallet: Number(data.walletBalance ?? data.wallet ?? 0) || 0,
    email: data.email || data.contactEmail || '',
    active: data.active !== false && String(data.status || 'active') !== 'suspended'
  };
}

function tierBadge(tier) {
  const map = { silver: 'gray', gold: 'warn', platinum: 'blue' };
  return `<span class="status-badge ${map[tier] || 'gray'}">${esc(tier)} · ${TIER_RATE[tier] || 0}%</span>`;
}

function render() {
  const tbody = document.getElementById('b2b-table-body');
  if (!tbody) return;

  const filtered = agents.filter((a) => typeFilter === 'all' || a.type === typeFilter);

  const activeAgents = agents.filter((a) => a.active);
  document.getElementById('b2b-kpi-agents').textContent = activeAgents.length;
  document.getElementById('b2b-kpi-credit').textContent =
    money(activeAgents.reduce((s, a) => s + a.creditLimit, 0));
  document.getElementById('b2b-kpi-wallet').textContent =
    money(agents.reduce((s, a) => s + a.wallet, 0));
  const avgCommission = activeAgents.length
    ? activeAgents.reduce((s, a) => s + (TIER_RATE[a.tier] || 0), 0) / activeAgents.length
    : 0;
  document.getElementById('b2b-kpi-commission').textContent = `${avgCommission.toFixed(1)}%`;

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5" data-i18n="admin.b2b.empty">No partner accounts yet.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((a) => {
    const utilisation = a.creditLimit > 0
      ? Math.min(100, Math.round((Math.max(0, a.creditLimit - a.wallet) / a.creditLimit) * 100))
      : 0;

    return `
      <tr>
        <td>
          <strong style="color:var(--text-h);">${esc(a.name)}</strong>
          <div style="font-size:.75rem;color:var(--text-muted);">${esc(a.email || '—')}</div>
        </td>
        <td>${esc(a.type)}</td>
        <td>${tierBadge(a.tier)}</td>
        <td>
          ${money(a.creditLimit)}
          <div class="ps-bar-bg" style="margin-top:6px;max-width:120px;">
            <div class="ps-bar" style="width:${utilisation}%;background:var(--blue);"></div>
          </div>
        </td>
        <td style="color:var(--green);">${money(a.wallet)}</td>
        <td>${a.active ? '<span class="status-badge good">active</span>' : '<span class="status-badge gray">suspended</span>'}</td>
        <td>
          <div class="row-actions" style="opacity:1;">
            <button class="ra-btn view" data-wallet-topup="${esc(a.id)}" title="Top up">
              <i class="fas fa-wallet"></i>
            </button>
            <button class="ra-btn ${a.active ? 'delete' : 'approve'}" data-agent-toggle="${esc(a.id)}" title="Toggle">
              <i class="fas fa-power-off"></i>
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');
}

async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('createdAt', 'desc')));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, COLLECTION));
    }
    agents = [];
    snap.forEach((d) => agents.push(normalize(d.id, d.data())));
    render();
  } catch (err) {
    console.error('[B2B] load failed:', err);
    const tbody = document.getElementById('b2b-table-body');
    if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-danger">Could not load partner accounts.</td></tr>';
  }
}

async function createAgent(event) {
  event.preventDefault();
  if (!db) return;

  const name = document.getElementById('b2b-name').value.trim();
  const type = document.getElementById('b2b-type').value;
  const tier = document.getElementById('b2b-tier').value;
  const creditLimit = Number(document.getElementById('b2b-credit').value || 0);
  const email = document.getElementById('b2b-email').value.trim();

  if (!name) {
    window.showToast?.('warn', 'Missing name', 'Enter an account name.');
    return;
  }
  if (agents.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
    window.showToast?.('warn', 'Duplicate account', `${name} already exists.`);
    return;
  }

  try {
    await addDoc(collection(db, COLLECTION), {
      name,
      type,
      tier,
      commissionPct: TIER_RATE[tier] || 0,
      creditLimit,
      walletBalance: 0,
      email,
      active: true,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    event.target.reset();
    document.getElementById('b2b-agent-form-card').style.display = 'none';
    await load();
    window.showToast?.('success', 'Account created', `${name} · ${type} · ${tier}`);
  } catch (err) {
    console.error('[B2B] create failed:', err);
    window.showToast?.('error', 'Save failed', 'Could not create the partner account.');
  }
}

async function toggleAgent(id) {
  if (!db) return;
  const agent = agents.find((a) => a.id === id);
  if (!agent) return;

  try {
    await updateDoc(doc(db, COLLECTION, id), {
      active: !agent.active,
      status: agent.active ? 'suspended' : 'active',
      updatedAt: serverTimestamp()
    });
    await load();
    window.showToast?.('success', 'Account updated',
      `${agent.name} ${agent.active ? 'suspended' : 'reactivated'}.`);
  } catch (err) {
    console.error('[B2B] toggle failed:', err);
    window.showToast?.('error', 'Update failed', 'Could not change the account status.');
  }
}

function openTopup(id) {
  const agent = agents.find((a) => a.id === id);
  if (!agent) return;
  activeAgentId = id;

  const subject = document.getElementById('topup-subject');
  if (subject) {
    subject.textContent = `${agent.name} · current wallet ${money(agent.wallet)}`;
  }

  const modalEl = document.getElementById('walletTopupModal');
  if (modalEl && window.bootstrap) {
    window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}

async function confirmTopup() {
  if (!db || !activeAgentId) return;

  const amountEl = document.getElementById('topup-amount');
  const amount = Number(amountEl ? amountEl.value : 0);
  if (!Number.isFinite(amount) || amount <= 0) {
    window.showToast?.('warn', 'Invalid amount', 'Enter a positive top-up amount.');
    return;
  }

  try {
    await updateDoc(doc(db, COLLECTION, activeAgentId), {
      walletBalance: increment(amount),
      updatedAt: serverTimestamp(),
      lastTopupAt: serverTimestamp(),
      lastTopupBy: window.DanahFirebase?.auth?.currentUser?.email || 'admin'
    });

    const modalEl = document.getElementById('walletTopupModal');
    if (modalEl && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    }
    if (amountEl) amountEl.value = '';
    await load();
    window.showToast?.('success', 'Wallet credited', `${money(amount)} added.`);
  } catch (err) {
    console.error('[B2B] top-up failed:', err);
    window.showToast?.('error', 'Top-up failed', 'Could not credit the wallet.');
  }
}

function bootstrap() {
  const toggle = document.getElementById('b2b-add-toggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      const card = document.getElementById('b2b-agent-form-card');
      if (card) card.style.display = card.style.display === 'none' ? '' : 'none';
    });
  }

  const form = document.getElementById('b2b-agent-form');
  if (form) form.addEventListener('submit', createAgent);

  const refresh = document.getElementById('b2b-refresh');
  if (refresh) refresh.addEventListener('click', load);

  const filter = document.getElementById('b2b-type-filter');
  if (filter) {
    filter.addEventListener('change', () => {
      typeFilter = filter.value;
      render();
    });
  }

  const confirmBtn = document.getElementById('topup-confirm');
  if (confirmBtn) confirmBtn.addEventListener('click', confirmTopup);

  const tbody = document.getElementById('b2b-table-body');
  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const topup = e.target.closest('[data-wallet-topup]');
      if (topup) { openTopup(topup.dataset.walletTopup); return; }
      const tog = e.target.closest('[data-agent-toggle]');
      if (tog) toggleAgent(tog.dataset.agentToggle);
    });
  }

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
}

window.danahOnPageReady(bootstrap);
