// support-tickets-page.js – Support inbox for the Danah admin compartment.
// Reads the `support_tickets` collection, filters by priority/status, and posts
// replies back onto the ticket's `messages` array.
import {
  collection, getDocs, query, orderBy, updateDoc, doc, arrayUnion, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COLLECTION = 'support_tickets';

let db = null;
let rows = [];
let statusFilter = 'all';
let priorityFilter = 'all';
let activeTicketId = null;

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
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function normalize(id, data) {
  const messages = Array.isArray(data.messages) ? data.messages : [];
  return {
    id,
    subject: data.subject || data.title || 'Untitled ticket',
    requester: data.requesterName || data.name || data.requesterEmail || data.email || '—',
    requesterEmail: data.requesterEmail || data.email || '',
    priority: String(data.priority || 'normal').toLowerCase(),
    status: String(data.status || 'open').toLowerCase(),
    updatedAt: toDate(data.updatedAt || data.createdAt),
    messages
  };
}

function priorityBadge(priority) {
  const map = { urgent: 'danger', high: 'warn', normal: 'blue', low: 'gray' };
  return `<span class="status-badge ${map[priority] || 'gray'}">${esc(priority)}</span>`;
}

function statusBadge(status) {
  const map = { open: 'blue', pending: 'warn', resolved: 'good' };
  return `<span class="status-badge ${map[status] || 'gray'}">${esc(status)}</span>`;
}

function setBody(html) {
  const tbody = document.getElementById('support-table-body');
  if (tbody) tbody.innerHTML = html;
}

function render() {
  const filtered = rows.filter((row) => {
    if (statusFilter !== 'all' && row.status !== statusFilter) return false;
    if (priorityFilter !== 'all' && row.priority !== priorityFilter) return false;
    return true;
  });

  document.getElementById('support-kpi-open').textContent =
    rows.filter((r) => r.status === 'open').length;
  document.getElementById('support-kpi-urgent').textContent =
    rows.filter((r) => r.priority === 'urgent' && r.status !== 'resolved').length;
  document.getElementById('support-kpi-resolved').textContent =
    rows.filter((r) => r.status === 'resolved').length;

  if (!filtered.length) {
    setBody('<tr><td colspan="6" class="text-center py-5" data-i18n="admin.support.empty">No support tickets found.</td></tr>');
    return;
  }

  setBody(filtered.map((row) => `
    <tr>
      <td>
        <strong style="color:var(--text-h);">${esc(row.subject)}</strong>
        <div style="font-size:.75rem;color:var(--text-muted);">${row.messages.length} messages</div>
      </td>
      <td>${esc(row.requester)}</td>
      <td>${priorityBadge(row.priority)}</td>
      <td>${statusBadge(row.status)}</td>
      <td style="font-size:.78rem;color:var(--text-muted);">${relTime(row.updatedAt)}</td>
      <td>
        <button class="ra-btn view" data-ticket="${esc(row.id)}" title="Reply">
          <i class="fas fa-reply"></i>
        </button>
      </td>
    </tr>`).join(''));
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
    rows = [];
    snap.forEach((d) => rows.push(normalize(d.id, d.data())));
    render();
  } catch (err) {
    console.error('[Support] load failed:', err);
    setBody('<tr><td colspan="6" class="text-center py-5 text-danger">Could not load support tickets.</td></tr>');
  }
}

function openTicket(id) {
  const ticket = rows.find((r) => r.id === id);
  if (!ticket) return;
  activeTicketId = id;

  const thread = document.getElementById('ticket-thread');
  if (thread) {
    thread.innerHTML = ticket.messages.length
      ? ticket.messages.map((m) => `
          <div style="border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin-bottom:8px;">
            <div style="font-size:.72rem;color:var(--text-muted);margin-bottom:4px;">
              ${esc(m.author || 'Requester')} · ${esc(m.at || '')}
            </div>
            <div style="font-size:.85rem;">${esc(m.body || m.message || '')}</div>
          </div>`).join('')
      : '<div style="font-size:.85rem;color:var(--text-muted);">No messages on this ticket yet.</div>';
  }

  const textarea = document.getElementById('ticket-reply-text');
  if (textarea) textarea.value = '';

  const modalEl = document.getElementById('ticketReplyModal');
  if (modalEl && window.bootstrap) {
    window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
  }
}

async function sendReply() {
  if (!db || !activeTicketId) return;
  const textarea = document.getElementById('ticket-reply-text');
  const body = textarea ? textarea.value.trim() : '';
  if (!body) {
    window.showToast?.('warn', 'Empty reply', 'Write a message before sending.');
    return;
  }

  try {
    await updateDoc(doc(db, COLLECTION, activeTicketId), {
      messages: arrayUnion({
        author: window.DanahFirebase?.auth?.currentUser?.email || 'Support',
        role: 'admin',
        body,
        at: new Date().toISOString()
      }),
      status: 'pending',
      updatedAt: serverTimestamp()
    });

    const row = rows.find((r) => r.id === activeTicketId);
    if (row) {
      row.messages.push({ author: 'Support', body, at: new Date().toISOString() });
      row.status = 'pending';
    }
    render();

    const modalEl = document.getElementById('ticketReplyModal');
    if (modalEl && window.bootstrap) {
      window.bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    }
    window.showToast?.('success', 'Reply sent', 'The ticket is now awaiting the customer.');
  } catch (err) {
    console.error('[Support] reply failed:', err);
    window.showToast?.('error', 'Reply failed', 'Could not append the message.');
  }
}

window.supportSetStatus = function (btn, status) {
  statusFilter = status;
  document.querySelectorAll('#support-status-tabs .t-tab').forEach((t) => t.classList.remove('on'));
  btn.classList.add('on');
  render();
};

document.addEventListener('DOMContentLoaded', () => {
  const priority = document.getElementById('support-priority-filter');
  if (priority) {
    priority.addEventListener('change', () => {
      priorityFilter = priority.value;
      render();
    });
  }

  const refresh = document.getElementById('btn-refresh-tickets');
  if (refresh) refresh.addEventListener('click', load);

  const tbody = document.getElementById('support-table-body');
  if (tbody) {
    tbody.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ticket]');
      if (btn) openTicket(btn.dataset.ticket);
    });
  }

  const send = document.getElementById('btn-send-reply');
  if (send) send.addEventListener('click', sendReply);

  if (initDb()) {
    load();
  } else {
    window.addEventListener('admin-auth-ready', load, { once: true });
  }
});
