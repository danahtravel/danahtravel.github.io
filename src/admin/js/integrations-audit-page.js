// integrations-audit-page.js – Service health, RBAC matrix and immutable admin audit log.
// Collection: audit_logs
import {
  collection, getDocs, query, orderBy, limit
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'audit_logs';
const STALE_HOURS = 24;

// Read-only reference matrix. Kept in code because the claims live in
// Firebase Auth custom claims / Firestore roles, not in a mutable collection.
const RBAC = [
  { capabilityKey: 'admin.integrations.capDashboard', roles: [true, true, true, true] },
  { capabilityKey: 'admin.integrations.capBookings', roles: [true, true, true, true] },
  { capabilityKey: 'admin.integrations.capRefunds', roles: [true, true, false, false] },
  { capabilityKey: 'admin.integrations.capPricing', roles: [true, true, false, false] },
  { capabilityKey: 'admin.integrations.capB2b', roles: [true, true, false, false] },
  { capabilityKey: 'admin.integrations.capUsers', roles: [true, false, false, false] },
  { capabilityKey: 'admin.integrations.capAudit', roles: [true, true, false, false] },
  { capabilityKey: 'admin.integrations.capSettings', roles: [true, false, false, false] }
];

let db = null;
let logs = [];
let searchTerm = '';
let rbacTranslated = false;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function initDb() {
  db = window.DanahFirebase?.db || null;
  return db;
}

function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function relTime(date) {
  if (!date) return '—';
  const mins = Math.floor((Date.now() - date.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// Health is inferred from audit evidence only — the browser cannot probe these
// third-party services, so an absent signal is reported as "no telemetry"
// rather than an invented "healthy".
function healthLabel(matches) {
  if (!matches.length) return { text: 'No telemetry', cls: 'gray' };
  const latest = matches[0].date;
  if (!latest) return { text: 'No telemetry', cls: 'gray' };
  const hours = (Date.now() - latest.getTime()) / 3600000;
  if (hours <= STALE_HOURS) return { text: 'Active', cls: 'good' };
  return { text: 'Stale', cls: 'warn' };
}

function setService(id, matchFn) {
  const el = document.getElementById(id);
  if (!el) return;
  const matches = logs.filter(matchFn);
  const label = healthLabel(matches);
  el.innerHTML = `<span class="status-badge ${label.cls}">${esc(label.text)}</span>`;
}

function renderRbac() {
  const body = document.getElementById('rbac-body');
  if (!body) return;

  body.innerHTML = RBAC.map((row) => {
    const cells = row.roles.map((allowed) => `
      <td>${allowed
        ? '<i class="fas fa-check" style="color:var(--green);"></i>'
        : '<i class="fas fa-xmark" style="color:var(--text-muted);"></i>'}</td>`).join('');
    return `<tr><td data-i18n="${esc(row.capabilityKey)}">${esc(row.capabilityKey.split('.').pop())}</td>${cells}</tr>`;
  }).join('');

  // Translate the capability labels once; core.js owns the only global hook for it.
  if (!rbacTranslated && typeof window.switchLang === 'function') {
    rbacTranslated = true;
    window.switchLang(document.documentElement.getAttribute('lang') || 'en');
  }
}

function render() {
  const body = document.getElementById('audit-tbody');
  if (!body) return;

  const term = searchTerm.trim().toLowerCase();
  const filtered = logs.filter((l) => {
    if (!term) return true;
    return [l.actor, l.action, l.target].join(' ').toLowerCase().includes(term);
  });

  document.getElementById('svc-count').textContent = String(logs.length);

  setService('svc-amadeus', (l) => /amadeus|gds|pnr|flight search/i.test(`${l.action} ${l.target}`));
  setService('svc-moyasar', (l) => /moyasar|webhook|invoice|payment/i.test(`${l.action} ${l.target}`));

  const feedEl = document.getElementById('svc-audit');
  if (feedEl) {
    feedEl.innerHTML = logs.length
      ? `<span class="status-badge ${healthLabel(logs).cls}">${esc(relTime(logs[0].date))}</span>`
      : '<span class="status-badge gray">No telemetry</span>';
  }

  if (!filtered.length) {
    body.innerHTML = '<tr><td colspan="4" class="text-center py-5" data-i18n="admin.integrations.empty">No audit events recorded yet.</td></tr>';
    return;
  }

  body.innerHTML = filtered.map((l) => `
    <tr>
      <td><strong style="color:var(--text-h);font-size:.83rem;">${esc(l.actor)}</strong></td>
      <td><span class="status-badge blue">${esc(l.action)}</span></td>
      <td style="font-size:.8rem;color:var(--text-muted);">${esc(l.target)}</td>
      <td style="font-size:.78rem;color:var(--text-muted);white-space:nowrap;">${esc(relTime(l.date))}</td>
    </tr>`).join('');
}

async function load() {
  if (!initDb()) return;
  try {
    let snap;
    try {
      snap = await getDocs(query(collection(db, COLLECTION), orderBy('timestamp', 'desc'), limit(200)));
    } catch (orderedErr) {
      snap = await getDocs(collection(db, COLLECTION));
    }

    logs = [];
    snap.forEach((d) => {
      const data = d.data();
      logs.push({
        id: d.id,
        actor: data.actorEmail || data.email || data.uid || 'System',
        action: data.action || data.event || 'UNKNOWN',
        target: data.target || data.page_title || data.target_url || '—',
        date: toDate(data.timestamp || data.createdAt)
      });
    });

    logs.sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
    render();
  } catch (err) {
    console.error('[Audit] load failed:', err);
    const body = document.getElementById('audit-tbody');
    if (body) body.innerHTML = '<tr><td colspan="4" class="text-center py-5 text-danger">Could not load the audit trail.</td></tr>';
  }
}

function bootstrap() {
  const refresh = document.getElementById('audit-refresh');
  if (refresh) refresh.addEventListener('click', load);

  const search = document.getElementById('audit-search');
  if (search) {
    search.addEventListener('input', () => {
      searchTerm = search.value;
      render();
    });
  }

  renderRbac();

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
