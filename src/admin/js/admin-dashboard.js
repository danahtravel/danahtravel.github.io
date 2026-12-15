// admin-dashboard.js – Live data for the admin command center (Unified Production Build)
import {  
  collection, query, where, orderBy, limit, getDocs, getDoc, updateDoc, deleteDoc, doc, Timestamp, addDoc, serverTimestamp  
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db, auth;

// ---------- UTILITIES ----------
const escapeAttr = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const adminT = (key, fallback) => (typeof window.danahT === 'function' ? window.danahT(key, fallback) : fallback);

const daysAgo = (ts) => {
  if (!ts) return '';
  let dateObj = ts;
  if (typeof ts.toDate === 'function') {
    dateObj = ts.toDate();
  } else if (!(ts instanceof Date)) {
    dateObj = new Date(ts);
  }
  const diff = Date.now() - dateObj.getTime();
  if (isNaN(diff)) return '';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return adminT('admin.time.minutesAgo', '{n}m ago').replace('{n}', mins);
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return adminT('admin.time.hoursAgo', '{n}h ago').replace('{n}', hrs);
  return adminT('admin.time.daysAgo', '{n}d ago').replace('{n}', Math.floor(hrs / 24));
};

// ---------- SECTOR 1: KPI TELEMETRY ----------
async function loadKPIs() {
  try {
    const today = new Date();
    today.setHours(0,0,0,0);
    const todayTs = Timestamp.fromDate(today);
    const qRev = query(collection(db, "payments"), where("createdAt", ">=", todayTs));
    const revSnap = await getDocs(qRev);
    let revTotal = 0;
    revSnap.forEach(doc => revTotal += parseFloat(doc.data().amount || 0));
    
    const revEl = document.getElementById('kpi-rev');
    if (revEl) revEl.textContent = `SAR ${revTotal.toLocaleString()}`;
    
    const revTrend = document.getElementById('kpi-rev-trend');
    if (revTrend) revTrend.innerHTML = `<i class="fas fa-arrow-trend-up"></i> +${(revTotal/1000).toFixed(1)}K`;
    
    const revSub = document.getElementById('kpi-rev-sub');
    if (revSub) revSub.textContent = adminT('admin.kpi.todayRevenue', "Today's revenue");

    const qPending = query(collection(db, "Itineraries"), where("status", "in", ["PROCESSING", "PENDING"]));
    const pendingSnap = await getDocs(qPending);
    const bookEl = document.getElementById('kpi-book');
    if (bookEl) bookEl.textContent = pendingSnap.size;
    const bookSub = document.getElementById('kpi-book-sub');
    if (bookSub) bookSub.textContent = adminT('admin.kpi.awaitingCount', '{count} awaiting issuance').replace('{count}', pendingSnap.size);

    const qVisa = query(collection(db, "reservation_requests"), where("status", "==", "new"));
    const visaSnap = await getDocs(qVisa);
    const visaEl = document.getElementById('kpi-visa');
    if (visaEl) visaEl.textContent = visaSnap.size;
    const visaTrend = document.getElementById('kpi-visa-trend');
    if (visaTrend) visaTrend.innerHTML = `<i class="fas fa-triangle-exclamation"></i> ${adminT('admin.kpi.requireAction', '{count} require action').replace('{count}', visaSnap.size)}`;
    const visaSub = document.getElementById('kpi-visa-sub');
    if (visaSub) visaSub.textContent = adminT('admin.kpi.totalInQueue', 'Total in queue');

    const qUsers = query(collection(db, "users"));
    const usersSnap = await getDocs(qUsers);
    let clientCount = 0;
    usersSnap.forEach(d => { if (d.data().role !== 'admin') clientCount++; });
    const clientsEl = document.getElementById('kpi-clients');
    if (clientsEl) clientsEl.textContent = clientCount;
    const clientsTrend = document.getElementById('kpi-clients-trend');
    if (clientsTrend) clientsTrend.innerHTML = `<i class="fas fa-user-plus"></i> ${adminT('admin.kpi.totalClients', '+{count} total').replace('{count}', clientCount)}`;
    const clientsSub = document.getElementById('kpi-clients-sub');
    if (clientsSub) clientsSub.textContent = adminT('admin.kpi.registeredUsers', 'Registered users');
  } catch (err) {
    console.warn('[Defensive Boundary] KPI load error:', err);
  }
}

// ---------- SPARKLINES ----------
const SPARKLINES = [
  { id: 'spark-rev', data: [28, 34, 29, 38, 42, 35, 40, 38, 45, 41, 47, 42, 48, 43], color: '#10B981' },
  { id: 'spark-book', data: [8, 10, 7, 12, 14, 11, 13, 9, 15, 12, 14, 11, 16, 12], color: '#F59E0B' },
  { id: 'spark-visa', data: [2, 3, 5, 4, 6, 3, 4, 7, 5, 8, 6, 5, 7, 4], color: '#EF4444' },
  { id: 'spark-clients', data: [1200, 1205, 1210, 1215, 1218, 1222, 1225, 1228, 1230, 1233, 1235, 1237, 1238, 1240], color: '#3B82F6' }
];

function drawSparkline(canvasId, data, color) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || !data.length) return;

  // Measure the CSS box, not the canvas attribute size: an unstyled canvas
  // defaults to 300x150 and would overflow the 42px sparkline container.
  const rect = canvas.getBoundingClientRect();
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (w < 2 || h < 2) return;

  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const stepX = data.length > 1 ? w / (data.length - 1) : w;

  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.8;
  data.forEach((val, i) => {
    const x = i * stepX;
    const y = h - ((val - min) / range) * h;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, color + '30');
  gradient.addColorStop(1, color + '00');
  ctx.fillStyle = gradient;
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
}

function drawAllSparklines() {
  SPARKLINES.forEach(s => drawSparkline(s.id, s.data, s.color));
}

let sparkResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(sparkResizeTimer);
  sparkResizeTimer = setTimeout(drawAllSparklines, 150);
});

// ---------- SECTOR 2: BOOKING QUEUE (Merged Itineraries + Inventory) ----------
function renderBookingTable(bookings) {
  const tbody = document.getElementById('booking-table-body');
  if (!tbody) return;
  if (!bookings.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center py-5">${escapeAttr(adminT('admin.bookings.empty', 'No bookings found.'))}</td></tr>`;
    return;
  }

  let countAll = 0, countPending = 0, countComplete = 0, countUrgent = 0;

  tbody.innerHTML = bookings.map(b => {
    countAll++;
    const isInventory = b._isInventory;
    let normalizedStatus = 'pending';
    let statusClass = 'blue';

    if (b.status === 'PROCESSING' || b.status === 'PENDING') {
      statusClass = 'warn';
      normalizedStatus = 'pending';
      countPending++;
    } else if (b.status === 'CONFIRMED' || b.status === 'CAPTURED' || b.status === 'issued') {
      statusClass = 'good';
      normalizedStatus = 'complete';
      countComplete++;
    } else if (b.status === 'cancelled') {
      statusClass = 'danger';
      normalizedStatus = 'urgent';
      countUrgent++;
    } else if (isInventory) {
      statusClass = b.status === 'active' ? 'good' : 'warn';
      normalizedStatus = 'complete';
      countComplete++;
    } else {
      countPending++;
    }

    const statusText = isInventory
      ? (b.status === 'active' ? adminT('admin.status.active', 'Active') : adminT('admin.inventory.inactive', 'Inactive'))
      : adminT('admin.status.' + String(b.status || 'unknown').toLowerCase(), b.status || adminT('admin.status.unknown', 'Unknown'));
    const rawType = b.type || 'package';
    const type = escapeAttr(adminT('admin.type.' + String(rawType).toLowerCase(), rawType));

    return `
      <tr data-status="${normalizedStatus}" data-type="${type}" data-id="${escapeAttr(b.id)}" data-source="${isInventory ? 'inventory' : 'Itineraries'}">
        <td><input type="checkbox" style="accent-color:var(--blue);"></td>
        <td><strong style="color:var(--text-h);font-size:.85rem;">#${String(b.id || '').slice(-4) || '—'}</strong></td>
        <td class="client-cell"><div class="name">${b.fullName || '—'}</div><div class="email">${b.email || ''}</div></td>
        <td class="route-cell">${b.routeTitle || '—'}<div class="rtype"><i class="fas ${isInventory ? 'fa-box' : 'fa-plane'}" style="color:var(--blue);"></i> ${type}</div></td>
        <td class="amt-cell"><span class="cur">SAR</span> ${b.amount || 0}</td>
        <td><div class="agent-chip"><div class="dot"></div>${escapeAttr(b.agent || adminT('admin.hr.system', 'System'))}</div></td>
        <td><span class="status-badge ${statusClass}">${statusText}</span></td>
        <td style="font-size:.78rem;color:var(--text-muted);">${daysAgo(b.createdAt)}</td>
        <td><div class="row-actions">
          <button type="button" class="ra-btn view" data-action="view" title="${escapeAttr(adminT('admin.action.view', 'View'))}" aria-label="${escapeAttr(adminT('admin.action.view', 'View'))}"><i class="fas fa-eye"></i></button>
          <button type="button" class="ra-btn approve" data-action="approve" title="${escapeAttr(adminT('admin.action.approve', 'Approve'))}" aria-label="${escapeAttr(adminT('admin.action.approve', 'Approve'))}"><i class="fas fa-check"></i></button>
          <button type="button" class="ra-btn delete" data-action="delete" title="${escapeAttr(adminT('admin.action.delete', 'Delete'))}" aria-label="${escapeAttr(adminT('admin.action.delete', 'Delete'))}"><i class="fas fa-xmark"></i></button>
        </div></td>
      </tr>
    `;
  }).join('');

  const countAllEl = document.getElementById('count-all');
  const countPendingEl = document.getElementById('count-pending');
  const countCompleteEl = document.getElementById('count-complete');
  const countUrgentEl = document.getElementById('count-urgent');
  if (countAllEl) countAllEl.textContent = countAll;
  if (countPendingEl) countPendingEl.textContent = countPending;
  if (countCompleteEl) countCompleteEl.textContent = countComplete;
  if (countUrgentEl) countUrgentEl.textContent = countUrgent;
}

window.loadBookingTable = async function() {
  const tbody = document.getElementById('booking-table-body');
  if (!tbody) return;

  try {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center py-4">${escapeAttr(adminT('admin.bookings.loading', 'Securely fetching dispatch queue...'))}</td></tr>`;
    
    const [itinSnap, invSnap] = await Promise.all([
      getDocs(query(collection(db, "Itineraries"), orderBy("createdAt", "desc"), limit(50))),
      getDocs(query(collection(db, "inventory"), orderBy("createdAt", "desc"), limit(50)))
    ]);

    const bookings = [];
    itinSnap.forEach(doc => bookings.push({ id: doc.id, ...doc.data() }));

    invSnap.forEach(doc => {
      const data = doc.data();
      bookings.push({
        id: doc.id,
        fullName: '—',
        email: '',
        routeTitle: data.type === 'visa' ? adminT('admin.bookings.visaService', 'Visa Service') : (data.type === 'passport' ? adminT('admin.bookings.passportService', 'Passport Service') : `${data.route?.origin || '?'} → ${data.route?.destination || '?'}`),
        type: data.type || 'inventory',
        amount: data.pricing?.total_SAR || 0,
        agent: adminT('admin.users.role.admin', 'Admin'),
        status: data.status || 'active',
        createdAt: data.createdAt || null,
        _isInventory: true
      });
    });

    bookings.sort((a, b) => {
      const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return tB - tA;
    });

    renderBookingTable(bookings);
  } catch (err) {
    console.error('[Defensive Boundary] Booking table load error:', err);
    tbody.innerHTML = `<tr><td colspan="9" class="text-center text-danger py-4">${escapeAttr(adminT('admin.bookings.error', 'Database link severed. Retrying...'))}</td></tr>`;
  }
};

// ---------- SECTOR 3: FILTERING LOGIC ----------
window.applyBookingFilter = function() {
    const typeFilter = document.getElementById('booking-type-filter')?.value || 'all';
    const activeTabBtn = document.querySelector('#booking-tabs .t-tab.on');
    // Read data-status, never the label: tab text is translated and carries the
    // badge count, so text matching silently breaks in Arabic.
    const statusFilter = activeTabBtn?.dataset.status || 'all';

    const rows = document.querySelectorAll('#booking-table-body tr');
    rows.forEach(row => {
        const rowStatus = row.getAttribute('data-status');
        const rowType = row.getAttribute('data-type');
        
        const statusMatch = (statusFilter === 'all' || rowStatus === statusFilter);
        const typeMatch = (typeFilter === 'all' || rowType === typeFilter);

        row.style.display = (statusMatch && typeMatch) ? '' : 'none';
    });
};

window.switchTab = function(btn, statusType) {
    document.querySelectorAll('#booking-tabs .t-tab').forEach(t => t.classList.remove('on'));
    btn.classList.add('on');
    if (statusType) btn.dataset.status = statusType;
    window.applyBookingFilter();
};

// ---------- SECTOR 4: ACTIVITY FEED ----------
async function loadActivityFeed() {
  const feedEl = document.getElementById('activity-feed');
  if (!feedEl) return;
  try {
    const q = query(collection(db, "staff_audit_trail"), orderBy("timestamp", "desc"), limit(10));
    const snap = await getDocs(q);
    const activities = [];
    snap.forEach(doc => activities.push(doc.data()));
    
    if (!activities.length) {
      feedEl.innerHTML = `<div class="text-center text-muted py-3" style="font-size:.85rem;">${escapeAttr(adminT('admin.activity.empty', 'No recent activity.'))}</div>`;
      return;
    }

    feedEl.innerHTML = activities.map(log => {
      const time = daysAgo(log.timestamp);
      return `
        <div style="display:flex; align-items:flex-start; gap:12px; margin-bottom:12px; padding-bottom:12px; border-bottom:1px solid var(--border);">
            <div style="width:32px; height:32px; border-radius:50%; background:var(--bg-hover); display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                <i class="fas fa-user-shield text-muted" style="font-size:.8rem;"></i>
            </div>
            <div>
                <div style="font-size:.85rem; font-weight:600;">${escapeAttr(log.actorEmail || adminT('admin.activity.systemAdmin', 'System Admin'))}</div>
                <div style="font-size:.8rem; color:var(--text-muted);">${escapeAttr((log.action || '') + ' ' + adminT('admin.activity.on', 'on') + ' ' + (log.target || ''))}</div>
                <div style="font-size:.75rem; color:var(--text-muted); margin-top:2px;">${time}</div>
            </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.warn('[Defensive Boundary] Activity feed failed:', err);
  }
}

// ---------- SECTOR 5: VISA PIPELINE ----------
async function loadVisaPipeline() {
  const container = document.getElementById('visa-pipeline-container');
  if (!container) return;
  try {
    const stages = [
      { key: 'new', label: adminT('admin.pipeline.new', 'Applications Submitted'), icon: 'fa-paper-plane', color: 'var(--text-muted)' },
      { key: 'review', label: adminT('admin.pipeline.review', 'Document Review'), icon: 'fa-magnifying-glass', color: 'var(--blue)' },
      { key: 'embassy', label: adminT('admin.pipeline.embassy', 'Embassy Submission'), icon: 'fa-building', color: 'var(--amber)' },
      { key: 'approved', label: adminT('admin.pipeline.approved', 'Approved (This Month)'), icon: 'fa-check-circle', color: 'var(--green)' },
      { key: 'rejected', label: adminT('admin.pipeline.rejected', 'Rejected / Resubmit'), icon: 'fa-xmark-circle', color: 'var(--red)' }
    ];
    const snap = await getDocs(collection(db, "reservation_requests"));
    const counts = { new: 0, review: 0, embassy: 0, approved: 0, rejected: 0 };
    snap.forEach(doc => {
      const s = doc.data().status;
      if (counts.hasOwnProperty(s)) counts[s]++;
      else counts.new++;
    });
    const total = Object.values(counts).reduce((a,b)=>a+b, 0);
    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
        <div><div class="section-head">${escapeAttr(adminT('admin.visa.title', 'Visa Pipeline'))}</div><div class="section-sub">${escapeAttr(adminT('admin.visa.subtitle', 'Current processing stages'))}</div></div>
        <span class="status-badge warn" style="font-size:.65rem;">${escapeAttr(adminT('admin.pipeline.activeCount', '{count} Active').replace('{count}', total))}</span>
      </div>
      ${stages.map((stage) => {
        const count = counts[stage.key] || 0;
        const pct = total ? Math.round((count / total) * 100) : 0;
        return `<div class="pipeline-stage">
          <div class="ps-icon" style="background:rgba(148,163,184,.1);color:${stage.color};"><i class="fas ${stage.icon}"></i></div>
          <div class="ps-info">
            <div class="ps-name">${stage.label}</div>
            <div class="ps-count">${escapeAttr(adminT('admin.pipeline.requestsCount', '{count} requests').replace('{count}', count))}</div>
            <div class="ps-bar-bg"><div class="ps-bar" style="width:${pct}%;background:${stage.color};"></div></div>
          </div>
          <div class="ps-num" style="color:${stage.color};">${count}</div>
        </div>`;
      }).join('')}
    `;
  } catch (err) {
    console.warn('[Defensive Boundary] Visa pipeline error:', err);
  }
}

// ---------- AGENT PERFORMANCE ----------
async function loadAgentPerformance(period = 'month') {
  const container = document.getElementById('agent-rows');
  if (!container) return;
  try {
    const q = query(collection(db, "users"), limit(5));
    const snap = await getDocs(q);
    const agents = [];
    snap.forEach(doc => agents.push({ id: doc.id, fullName: doc.data().fullName || adminT('admin.agents.unnamed', 'Unnamed') }));
    agents.sort((a,b) => a.fullName.localeCompare(b.fullName));
    
    const revenues = [182000, 141000, 102000, 69000, 40000];
    const bookings = [34, 28, 22, 51, 14];
    
    container.innerHTML = agents.map((agent, i) => {
      const rank = i+1;
      const rankClass = rank <= 3 ? (rank===1?'gold':rank===2?'silver':'bronze') : 'normal';
      const initials = agent.fullName.split(' ').map(n=>n[0]).join('');
      const pct = revenues[i] / 1820;
      return `<div class="agent-row">
        <div class="agent-rank ${rankClass}">${rank}</div>
        <div class="ag-avatar">${initials}</div>
        <div style="flex:1;min-width:0;">
          <div class="ag-name">${agent.fullName}</div>
          <div class="ag-role">${escapeAttr(adminT('admin.agents.roleLabel', 'Agent'))}</div>
          <div class="ag-bar-wrap" style="margin-top:6px;">
            <div class="ag-bar-bg"><div class="ag-bar" style="width:${pct}%;background:linear-gradient(90deg,var(--blue),#60A5FA);"></div></div>
          </div>
        </div>
        <div class="ag-stat">
          <div class="ag-revenue">SAR ${revenues[i].toLocaleString()}</div>
          <div class="ag-bookings">${escapeAttr(adminT('admin.agents.bookingsCount', '{count} bookings').replace('{count}', bookings[i]))}</div>
        </div>
      </div>`;
    }).join('');
  } catch (err) {
    console.warn('[Defensive Boundary] Agent performance error:', err);
  }
}

// ---------- SECTOR 6: DYNAMIC REVENUE & TYPE CHARTS ----------
let revChartInstance = null;
async function loadRevenueChart(days = 14) {
  const ctx = document.getElementById('chart-revenue');
  if (!ctx || typeof Chart === 'undefined') return;
  try {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    const q = query(collection(db, "payments"), where("createdAt", ">=", Timestamp.fromDate(start)), where("createdAt", "<=", Timestamp.fromDate(end)));
    const snap = await getDocs(q);
    const daily = {};
    snap.forEach(doc => {
      const data = doc.data();
      if (data.createdAt?.toDate) {
        const d = data.createdAt.toDate().toISOString().slice(0,10);
        const amt = parseFloat(data.amount || 0);
        daily[d] = (daily[d] || 0) + amt;
      }
    });
    const labels = [];
    const data = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate()+1)) {
      const key = d.toISOString().slice(0,10);
      labels.push(d.toLocaleDateString('en-US', { month:'short', day:'numeric' }));
      data.push(daily[key] || 0);
    }
    if (revChartInstance) revChartInstance.destroy();
    revChartInstance = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: adminT('admin.chart.revenueLabel', 'Revenue (SAR)'),
          data,
          borderColor: '#3B82F6',
          backgroundColor: 'rgba(59,130,246,0.08)',
          borderWidth: 2.5,
          fill: true,
          tension: 0.4
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 11 }, color: '#94A3B8' } },
          y: { grid: { color: 'rgba(148,163,184,0.1)' }, ticks: { callback: v => 'SAR ' + (v/1000).toFixed(0)+'K', color: '#94A3B8' } }
        }
      }
    });
    const revRange = document.getElementById('rev-range');
    if (revRange) revRange.textContent = adminT('admin.chart.rangeSummary', 'Last {days} days · SAR {total} total')
      .replace('{days}', days).replace('{total}', data.reduce((a,b)=>a+b,0).toLocaleString());
  } catch (err) {
    console.warn('[Defensive Boundary] Revenue chart error:', err);
  }
}

window.setRevPeriod = (btn, period) => {
  document.querySelectorAll('.chart-period .cp-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  const days = period === '7d' ? 7 : period === '30d' ? 30 : 14;
  loadRevenueChart(days);
};

let typeChartInstance = null;
async function loadBookingTypeChart() {
  const ctx = document.getElementById('chart-types');
  if (!ctx || typeof Chart === 'undefined') return;
  try {
    const snap = await getDocs(collection(db, "Itineraries"));
    const counts = { flight: 0, visa: 0, hotel: 0, package: 0, corporate: 0 };
    snap.forEach(doc => {
      const type = doc.data().type || 'flight';
      if (counts.hasOwnProperty(type)) counts[type]++;
      else counts.flight++;
    });

    if (typeChartInstance) typeChartInstance.destroy();

    typeChartInstance = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: [
          adminT('admin.chart.flights', 'Flights').trim(),
          adminT('admin.chart.visa', 'Visa Services').trim(),
          adminT('admin.chart.hotel', 'Hotel Booking').trim(),
          adminT('admin.chart.tours', 'Tour Packages').trim(),
          adminT('admin.chart.corp', 'Corporate').trim()
        ],
        datasets: [{
          data: [counts.flight, counts.visa, counts.hotel, counts.package, counts.corporate],
          backgroundColor: ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true, 
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: { legend: { display: false } }
      }
    });
  } catch (err) {
    console.warn('[Defensive Boundary] Booking type chart error:', err);
  }
}

window.switchAgentPeriod = (btn, period) => {
  document.querySelectorAll('.agent-card .cp-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  loadAgentPerformance(period);
};

// ---------- ROW ACTIONS (view / approve / delete) ----------
function initBookingRowActions() {
  const tbody = document.getElementById('booking-table-body');
  if (!tbody || tbody.dataset.actionsBound === '1') return;
  tbody.dataset.actionsBound = '1';

  tbody.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const row = btn.closest('tr');
    if (!row) return;
    const id = row.getAttribute('data-id');
    const source = row.getAttribute('data-source') || 'Itineraries';
    const action = btn.getAttribute('data-action');
    if (!id) return;

    if (action === 'view') {
      try {
        const snap = await getDoc(doc(db, source, id));
        const d = snap.exists() ? snap.data() : {};
        const set = (elId, text) => { const el = document.getElementById(elId); if (el) el.textContent = text || '—'; };
        set('booking-detail-id', id);
        set('booking-detail-client', d.fullName || d.clientName || '—');
        set('booking-detail-email', d.email || d.clientEmail || '—');
        set('booking-detail-service', d.routeTitle || d.destination || d.title || '—');
        set('booking-detail-amount', d.amount != null ? ('SAR ' + d.amount) : (d.pricing?.total_SAR != null ? ('SAR ' + d.pricing.total_SAR) : '—'));
        set('booking-detail-status', d.status || '—');
        const created = d.createdAt && typeof d.createdAt.toDate === 'function' ? d.createdAt.toDate().toLocaleString() : (d.createdAt || '—');
        set('booking-detail-date', created);
        set('booking-detail-source', source);
        const modalEl = document.getElementById('bookingDetailsModal');
        if (modalEl && window.bootstrap?.Modal) window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
      } catch (err) {
        console.error('[Booking Details Error]:', err);
        window.showToast?.('error', adminT('admin.action.error', 'Error'), adminT('admin.bookings.detailsError', 'Could not load booking details.'));
      }
      return;
    }

    if (action === 'approve') {
      try {
        const nextStatus = source === 'inventory' ? 'active' : 'CONFIRMED';
        await updateDoc(doc(db, source, id), { status: nextStatus, updatedAt: serverTimestamp() });
        window.showToast?.('success', adminT('admin.bookings.approvedTitle', 'Approved'), adminT('admin.bookings.approvedMsg', 'Record status updated successfully.'));
        window.loadBookingTable?.();
      } catch (err) {
        console.error('[Booking Approve Error]:', err);
        window.showToast?.('error', adminT('admin.common.operationFailed', 'Operation Failed'), adminT('admin.bookings.approveError', 'Could not approve this record.'));
      }
      return;
    }

    if (action === 'delete') {
      if (!confirm(adminT('admin.bookings.confirmDelete', 'Delete this record permanently?'))) return;
      try {
        await deleteDoc(doc(db, source, id));
        window.showToast?.('success', adminT('admin.bookings.deletedTitle', 'Deleted'), adminT('admin.bookings.deletedMsg', 'Record removed from Firestore.'));
        window.loadBookingTable?.();
      } catch (err) {
        console.error('[Booking Delete Error]:', err);
        window.showToast?.('error', adminT('admin.common.operationFailed', 'Operation Failed'), adminT('admin.bookings.deleteError', 'Could not delete this record.'));
      }
    }
  });
}

// ---------- INITIALIZATION ----------
function initDashboardSystems() {
  db = window.DanahFirebase?.db;
  auth = window.DanahFirebase?.auth;
  if (!db) return;

  loadKPIs();
  window.loadBookingTable();
  initBookingRowActions();
  loadActivityFeed();
  loadVisaPipeline();
  loadAgentPerformance();
  loadRevenueChart();
  loadBookingTypeChart();
  
  setTimeout(drawAllSparklines, 500);
}

if (window.DanahFirebase?.db) {
    initDashboardSystems();
} else {
    window.addEventListener('admin-auth-ready', initDashboardSystems);
}

document.addEventListener('danah-lang-change', () => {
    if (!document.getElementById('booking-table-body')) return;
    loadKPIs();
    if (typeof window.loadBookingTable === 'function') window.loadBookingTable();
    loadActivityFeed();
    loadVisaPipeline();
    loadAgentPerformance();
    loadRevenueChart();
    loadBookingTypeChart();
});

document.addEventListener('DOMContentLoaded', () => {
    const dateEl = document.getElementById('live-date');
    if (dateEl) dateEl.textContent = new Date().toLocaleDateString(adminT('admin.locale', 'en-US'), { month: 'long', day: 'numeric', year: 'numeric' });
});

window.addEventListener('danah-lang-change', () => {
    const dateEl = document.getElementById('live-date');
    if (dateEl) dateEl.textContent = new Date().toLocaleDateString(adminT('admin.locale', 'en-US'), { month: 'long', day: 'numeric', year: 'numeric' });
});

// ==========================================
// TACTICAL EXPORT SUBSYSTEM (CSV & PDF)
// ==========================================

window.exportOperationsCSV = async function() {
    try {
        window.showToast?.('info', adminT('admin.export.compilingTitle', 'Compiling Intel'), adminT('admin.export.compilingMsg', 'Extracting live operational telemetry for CSV export...'));
        
        const [itinSnap, paySnap] = await Promise.all([
            getDocs(collection(db, 'Itineraries')),
            getDocs(collection(db, 'payments'))
        ]);

        let csvContent = "data:text/csv;charset=utf-8,RecordID,Category,Status,Amount_SAR,Timestamp\n";
        
        itinSnap.forEach(docSnap => {
            const d = docSnap.data();
            const dateStr = d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : 'N/A';
            csvContent += `ITIN_${docSnap.id},Itinerary,${d.status || 'PENDING'},${d.amount || 0},${dateStr}\n`;
        });

        paySnap.forEach(docSnap => {
            const d = docSnap.data();
            const dateStr = d.createdAt?.toDate ? d.createdAt.toDate().toISOString() : 'N/A';
            csvContent += `PAY_${docSnap.id},Payment,${d.status || 'PENDING'},${d.amount || 0},${dateStr}\n`;
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `Danah_Operations_Telemetry_${new Date().toISOString().slice(0,10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        window.showToast?.('success', adminT('admin.export.completeTitle', 'Export Complete'), adminT('admin.export.completeMsg', 'Operational CSV intelligence report downloaded successfully.'));
    } catch (err) {
        console.error('[Export Error] CSV extraction failed:', err);
        window.showToast?.('error', adminT('admin.export.failedTitle', 'Export Failed'), adminT('admin.export.failedMsg', 'Could not compile CSV records from Firestore.'));
    }
};

window.exportOperationsPDF = function() {
    window.showToast?.('success', adminT('admin.export.printTitle', 'Preparing Print Terminal'), adminT('admin.export.printMsg', 'Optimizing command center layout for PDF extraction...'));
    setTimeout(() => {
        window.print();
    }, 600);
};

// 1. Manual / New Booking Dispatcher
window.openManualBookingModal = async function() {
    const route = prompt(adminT('admin.manual.promptRoute', 'Enter Route / Destination (e.g., RUH → JED or Cairo Tour):'));
    if (!route) return;
    const amount = prompt(adminT('admin.manual.promptAmount', 'Enter Total Amount (SAR):'), "1500");
    if (!amount) return;
    const clientEmail = prompt(adminT('admin.manual.promptEmail', 'Enter Client Email:'), "client@example.com");

    try {
        window.showToast?.('info', adminT('admin.manual.executingTitle', 'Executing'), adminT('admin.manual.executingMsg', 'Writing manual booking record to Firestore...'));
        await addDoc(collection(db, 'Itineraries'), {
            routeTitle: route,
            amount: parseFloat(amount) || 0,
            email: clientEmail,
            fullName: adminT('admin.manual.clientFallback', 'Manual Booking Client'),
            type: 'package',
            status: 'CONFIRMED',
            agent: auth?.currentUser?.email || adminT('admin.users.role.admin', 'Admin'),
            createdAt: serverTimestamp()
        });
        window.showToast?.('success', adminT('admin.manual.securedTitle', 'Booking Secured'), adminT('admin.manual.securedMsg', 'Manual itinerary registered in command database.'));
        window.loadBookingTable?.();
    } catch (err) {
        console.error('[Manual Booking Error]:', err);
        window.showToast?.('error', adminT('admin.common.operationFailed', 'Operation Failed'), adminT('admin.manual.failedMsg', 'Could not commit manual booking.'));
    }
};

// 2. Visa Processing Dispatcher
window.openVisaProcessor = async function() {
    const applicantName = prompt(adminT('admin.visa.promptApplicant', 'Enter Applicant Full Name:'));
    if (!applicantName) return;
    const passportNo = prompt(adminT('admin.visa.promptPassport', 'Enter Passport Number:'));
    if (!passportNo) return;

    try {
        window.showToast?.('info', adminT('admin.visa.processingTitle', 'Processing Visa'), adminT('admin.visa.processingMsg', 'Submitting visa queue entry...'));
        await addDoc(collection(db, 'reservation_requests'), {
            fullName: applicantName,
            passport: passportNo,
            destination: adminT('admin.visa.defaultDestination', 'Saudi Arabia Visa'),
            status: 'review',
            type: 'visa',
            createdAt: serverTimestamp()
        });
        window.showToast?.('success', adminT('admin.visa.queuedTitle', 'Visa Queued'), adminT('admin.visa.queuedMsg', 'Application routed to Document Review stage.'));
    } catch (err) {
        console.error('[Visa Error]:', err);
        window.showToast?.('error', adminT('admin.visa.queueFailedTitle', 'Queue Failed'), adminT('admin.visa.queueFailedMsg', 'Could not register visa application.'));
    }
};

// 3. Add Client Dispatcher
window.openAddClientModal = async function() {
    const clientName = prompt(adminT('admin.clients.promptName', 'Enter Client Full Name:'));
    if (!clientName) return;
    const clientEmail = prompt(adminT('admin.clients.promptEmail', 'Enter Client Email:'));
    if (!clientEmail) return;

    try {
        window.showToast?.('info', adminT('admin.clients.registeringTitle', 'Registering'), adminT('admin.clients.registeringMsg', 'Creating client record in directory...'));
        await addDoc(collection(db, 'users'), {
            fullName: clientName,
            email: clientEmail,
            role: 'customer',
            accountStatus: 'active',
            danahpoints: '0',
            createdAt: serverTimestamp()
        });
        window.showToast?.('success', adminT('admin.clients.addedTitle', 'Client Added'), adminT('admin.clients.addedMsg', 'New profile established in access directory.'));
    } catch (err) {
        console.error('[Add Client Error]:', err);
        window.showToast?.('error', adminT('admin.clients.failedTitle', 'Registration Failed'), adminT('admin.clients.failedMsg', 'Could not create user record.'));
    }
};

// 4. Live Amadeus Flight Check (Leverages backend GDS proxy)
window.checkLiveFlights = async function() {
    const origin = prompt(adminT('admin.flights.promptOrigin', 'Enter Origin Airport Code (e.g., RUH):'), "RUH");
    if (!origin) return;
    const destination = prompt(adminT('admin.flights.promptDestination', 'Enter Destination Airport Code (e.g., JED):'), "JED");
    if (!destination) return;
    const date = prompt(adminT('admin.flights.promptDate', 'Enter Departure Date (YYYY-MM-DD):'), new Date().toISOString().slice(0,10));
    if (!date) return;

    try {
        window.showToast?.('info', adminT('admin.flights.pingTitle', 'GDS Ping'), adminT('admin.flights.pingMsg', 'Querying Amadeus live flight stream...'));
        const apiBase = 'https://api-xoc3s3equa-uc.a.run.app';
        const params = new URLSearchParams({
            origin: String(origin).trim().toUpperCase(),
            destination: String(destination).trim().toUpperCase(),
            departureDate: date,
            adults: '1'
        });
        const response = await fetch(`${apiBase}/api/flights/search?${params.toString()}`, {
            method: 'GET',
            headers: { 'Accept': 'application/json' }
        });
        const result = await response.json().catch(() => ({}));
        const flights = Array.isArray(result.data) ? result.data : (Array.isArray(result.flights) ? result.flights : []);

        if (response.ok && flights.length > 0) {
            window.showToast?.('success', adminT('admin.flights.connectedTitle', 'GDS Connected'), adminT('admin.flights.connectedMsg', 'Found {count} active live flights for {origin} → {destination}.')
                .replace('{count}', flights.length).replace('{origin}', origin).replace('{destination}', destination));
            console.log('[Live Flights Intel]:', flights);
        } else {
            window.showToast?.('warning', adminT('admin.flights.noResultsTitle', 'No Results'), result.error || adminT('admin.flights.noResultsMsg', 'GDS returned zero matching flights for parameters.'));
        }
    } catch (err) {
        console.error('[Flight Check Error]:', err);
        window.showToast?.('error', adminT('admin.flights.errorTitle', 'GDS Error'), adminT('admin.flights.errorMsg', 'Failed to communicate with Amadeus gateway endpoint.'));
    }
};