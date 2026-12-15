// analytics-reports-page.js – Executive MIS reporting.
// Sources: payments (revenue), reservations (bookings/verticals), b2b_agents (partners).
import {
  collection, getDocs, query, orderBy
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const PAYMENTS = 'payments';
const RESERVATIONS = 'reservations';
const RESERVATIONS_FALLBACK = 'reservation_requests';
const AGENTS = 'b2b_agents';

const VERTICALS = ['flight', 'hotel', 'visa', 'package', 'umrah'];

let db = null;
let report = { rows: [], agents: [], totals: {} };

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const money = (n) => (window.formatSAR ? window.formatSAR(n) : `SAR ${Number(n || 0).toLocaleString()}`);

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

async function readAll(name) {
  const out = [];
  try {
    const snap = await getDocs(query(collection(db, name), orderBy('createdAt', 'desc')));
    snap.forEach((d) => out.push({ id: d.id, ...d.data() }));
  } catch (orderedErr) {
    const snap = await getDocs(collection(db, name));
    snap.forEach((d) => out.push({ id: d.id, ...d.data() }));
  }
  return out;
}

function verticalOf(record) {
  const raw = String(record.type || record.serviceType || record.vertical || '').toLowerCase();
  if (VERTICALS.includes(raw)) return raw;
  if (raw.includes('umrah') || raw.includes('ziyar')) return 'umrah';
  if (raw.includes('visa')) return 'visa';
  if (raw.includes('hotel')) return 'hotel';
  if (raw.includes('flight') || raw.includes('ticket')) return 'flight';
  if (raw.includes('package') || raw.includes('tour')) return 'package';
  return 'other';
}

function inRange(date, from, to) {
  if (!from && !to) return true;
  if (!date) return false;
  const t = date.getTime();
  if (from && t < from.getTime()) return false;
  if (to && t > to.getTime() + 86400000) return false;
  return true;
}

function rangeLabel(from, to) {
  const fmt = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  if (from && to) return `${fmt(from)} → ${fmt(to)}`;
  if (from) return `From ${fmt(from)}`;
  if (to) return `Until ${fmt(to)}`;
  return null;
}

async function buildReport() {
  if (!initDb()) return;

  const fromVal = document.getElementById('analytics-from')?.value;
  const toVal = document.getElementById('analytics-to')?.value;
  const vertical = document.getElementById('analytics-vertical')?.value || 'all';

  const from = fromVal ? new Date(fromVal) : null;
  const to = toVal ? new Date(toVal) : null;

  const labelEl = document.getElementById('analytics-range-label');
  const label = rangeLabel(from, to);
  if (labelEl) labelEl.textContent = label || 'All time';

  try {
    const [payments, reservationsPrimary, agents] = await Promise.all([
      readAll(PAYMENTS),
      readAll(RESERVATIONS),
      readAll(AGENTS)
    ]);

    // Some deployments still write to reservation_requests; fall back only if empty.
    let reservations = reservationsPrimary;
    if (!reservations.length) {
      reservations = await readAll(RESERVATIONS_FALLBACK);
    }

    const filteredPayments = payments.filter((p) => {
      const status = String(p.status || '').toUpperCase();
      // Only settled money counts as revenue; blank status is treated as settled.
      const settled = !status || status === 'CAPTURED' || status === 'PAID' || status === 'SUCCESS';
      if (!settled) return false;
      return inRange(toDate(p.createdAt || p.paidAt), from, to);
    });

    const filteredBookings = reservations.filter((r) => inRange(toDate(r.createdAt), from, to));

    const revenueByVertical = new Map();
    filteredBookings.forEach((r) => {
      const v = verticalOf(r);
      if (vertical !== 'all' && v !== vertical) return;
      const amount = Number(r.amount ?? r.total ?? r.pricing?.total_SAR ?? 0) || 0;
      const entry = revenueByVertical.get(v) || { count: 0, revenue: 0 };
      entry.count += 1;
      entry.revenue += amount;
      revenueByVertical.set(v, entry);
    });

    const revenueTotal = filteredPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const bookingCount = [...revenueByVertical.values()].reduce((s, e) => s + e.count, 0);
    const verticalRevenue = [...revenueByVertical.values()].reduce((s, e) => s + e.revenue, 0);
    const aov = bookingCount ? verticalRevenue / bookingCount : 0;

    const activeAgents = agents.filter((a) => a.active !== false && String(a.status || 'active') !== 'suspended');

    report = {
      rows: [...revenueByVertical.entries()]
        .map(([key, val]) => ({ key, ...val }))
        .sort((a, b) => b.revenue - a.revenue),
      agents: activeAgents
        .map((a) => ({
          name: a.name || a.accountName || 'Unnamed',
          tier: String(a.tier || a.commissionTier || 'silver').toLowerCase(),
          credit: Number(a.creditLimit || 0)
        }))
        .sort((a, b) => b.credit - a.credit)
        .slice(0, 8),
      totals: {
        revenue: revenueTotal,
        bookings: bookingCount,
        agents: activeAgents.length,
        aov,
        verticalRevenue
      }
    };

    render();
  } catch (err) {
    console.error('[Analytics] report failed:', err);
    const body = document.getElementById('analytics-vertical-body');
    if (body) body.innerHTML = '<tr><td colspan="4" class="text-center py-5 text-danger">Could not build the report.</td></tr>';
  }
}

function render() {
  const { totals, rows, agents } = report;

  document.getElementById('analytics-kpi-revenue').textContent = money(totals.revenue);
  document.getElementById('analytics-kpi-bookings').textContent = totals.bookings;
  document.getElementById('analytics-kpi-agents').textContent = totals.agents;
  document.getElementById('analytics-kpi-aov').textContent = money(totals.aov);

  const body = document.getElementById('analytics-vertical-body');
  if (body) {
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="4" class="text-center py-5" data-i18n="admin.analytics.empty">No bookings in this range.</td></tr>';
    } else {
      const denom = totals.verticalRevenue || 1;
      body.innerHTML = rows.map((r) => {
        const share = Math.round((r.revenue / denom) * 100);
        return `
          <tr>
            <td><span class="status-badge blue">${esc(r.key)}</span></td>
            <td>${r.count}</td>
            <td><strong>${money(r.revenue)}</strong></td>
            <td>
              ${share}%
              <div class="ps-bar-bg" style="margin-top:6px;max-width:110px;">
                <div class="ps-bar" style="width:${share}%;background:var(--blue);"></div>
              </div>
            </td>
          </tr>`;
      }).join('');
    }
  }

  const agentBody = document.getElementById('analytics-agents-body');
  if (agentBody) {
    if (!agents.length) {
      agentBody.innerHTML = '<tr><td colspan="3" class="text-center py-5" data-i18n="admin.analytics.emptyAgents">No B2B agents found.</td></tr>';
    } else {
      agentBody.innerHTML = agents.map((a) => `
        <tr>
          <td><strong style="color:var(--text-h);">${esc(a.name)}</strong></td>
          <td><span class="status-badge ${a.tier === 'platinum' ? 'blue' : a.tier === 'gold' ? 'warn' : 'gray'}">${esc(a.tier)}</span></td>
          <td>${money(a.credit)}</td>
        </tr>`).join('');
    }
  }
}

function exportCsv() {
  const { rows, totals } = report;
  if (!rows.length) {
    window.showToast?.('warn', 'Nothing to export', 'Run a report with at least one row.');
    return;
  }

  const lines = ['Vertical,Bookings,Revenue_SAR,Share_Pct'];
  const denom = totals.verticalRevenue || 1;
  rows.forEach((r) => {
    const share = ((r.revenue / denom) * 100).toFixed(1);
    lines.push(`${r.key},${r.count},${r.revenue.toFixed(2)},${share}`);
  });
  lines.push(`TOTAL,${totals.bookings},${totals.verticalRevenue.toFixed(2)},100.0`);

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Danah_MIS_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  window.showToast?.('success', 'Export ready', 'MIS CSV downloaded.');
}

function bootstrap() {
  const run = document.getElementById('analytics-run');
  if (run) run.addEventListener('click', buildReport);

  const exp = document.getElementById('analytics-export');
  if (exp) exp.addEventListener('click', exportCsv);

  ['analytics-from', 'analytics-to', 'analytics-vertical'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', buildReport);
  });

  if (initDb()) {
    buildReport();
  } else {
    window.addEventListener('admin-auth-ready', buildReport, { once: true });
  }
}

if (typeof window.danahOnPageReady === 'function') {
  window.danahOnPageReady(bootstrap);
} else {
  document.addEventListener('DOMContentLoaded', bootstrap);
}
