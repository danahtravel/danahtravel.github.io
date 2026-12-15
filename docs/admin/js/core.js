/* ============================================================
   ADMIN SHARED CORE – admin/js/core.js
   i18n engine + reusable UI helpers (toasts, sidebar, theme)
   ============================================================ */

import { collection, query, orderBy, limit, onSnapshot } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

// ==========================================
// LIVE ACTIVITY FEED (WEBSOCKET LISTENER)
// ==========================================
export function initLiveActivityFeed() {
    const db = window.DanahFirebase?.db;
    const feedContainer = document.getElementById('activity-feed');
    
    // Safety check: ensure DOM element and DB exist before mounting listener
    if (!feedContainer || !db) return;

    // 1. Construct the Query: Latest 8 events, ordered by timestamp
    const q = query(
        collection(db, "activity_log"),
        orderBy("timestamp", "desc"),
        limit(8)
    );

    // 2. Mount the Real-Time Listener
    onSnapshot(q, (snapshot) => {
        // Clear skeleton loader or previous nodes instantly
        feedContainer.innerHTML = ''; 

        if (snapshot.empty) {
            feedContainer.innerHTML = `
                <div class="feed-item">
                    <div class="feed-msg" style="color:var(--text-muted);">Awaiting telemetry...</div>
                </div>`;
            return;
        }

        // 3. Process the Document Stream
        snapshot.forEach((doc) => {
            const data = doc.data();
            
            // Extract a username from the email (e.g., "admin@danahtravel.sa" -> "admin")
            const adminName = data.email ? data.email.split('@')[0] : 'System';
            const timeStr = formatRelativeTime(data.timestamp);
            
            // 4. Tactical UI Assignment (Colors & Icons based on action)
            let iconClass = 'fa-bolt';
            let iconBg = 'var(--blue-light)';
            let iconColor = 'var(--blue)';
            let actionText = data.action;

            if (data.action === 'ADMIN_NAVIGATION') {
                iconClass = 'fa-compass';
                iconBg = 'rgba(148,163,184,.15)'; // Grayed out for standard nav
                iconColor = 'var(--text-muted)';
                actionText = `navigated to <em>${data.page_title || data.target_url}</em>`;
            } else if (data.action === 'BOOKING_CREATED') {
                iconClass = 'fa-file-invoice-dollar';
                iconBg = 'rgba(16,185,129,.1)'; // Green for revenue operations
                iconColor = 'var(--green)';
                actionText = `created a new booking`;
            } else if (data.action === 'WARNING') {
                iconClass = 'fa-triangle-exclamation';
                iconBg = 'rgba(245,158,11,.1)'; // Amber for alerts
                iconColor = 'var(--amber)';
            }

            // 5. Construct & Inject the DOM Node
            const html = `
                <div class="feed-item">
                    <div class="feed-icon" style="background:${iconBg}; color:${iconColor};">
                        <i class="fas ${iconClass}"></i>
                    </div>
                    <div>
                        <div class="feed-msg">
                            <strong>${adminName}</strong> ${actionText}
                        </div>
                        <div class="feed-time">${timeStr}</div>
                    </div>
                </div>
            `;
            
            feedContainer.insertAdjacentHTML('beforeend', html);
        });
    }, (error) => {
        console.error("Activity Feed Stream Interrupted:", error);
        feedContainer.innerHTML = `
            <div class="feed-item">
                <div class="feed-msg" style="color:var(--red);">Telemetry connection lost.</div>
            </div>`;
    });
}

// ==========================================
// TEMPORAL MATH HELPER
// ==========================================
function formatRelativeTime(isoString) {
    if (!isoString) return 'Just now';
    
    const eventTime = new Date(isoString).getTime();
    const now = Date.now();
    const diffSeconds = Math.floor((now - eventTime) / 1000);
    
    if (diffSeconds < 60) return 'Just now';
    if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
    if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
    return `${Math.floor(diffSeconds / 86400)}d ago`;
}


// ---------- I18N DICTIONARY ----------
const danahI18n = {
  en: {
	"preloader.label": "Loading Experience…",    
    "admin.sidebar.commandCenter": "Command Center",
    "admin.sidebar.invoice": "Invoice Generator",
    "admin.sidebar.packages": "Packages",
    "admin.sidebar.hotelOps": "Hotel & Payload Ops",
    "admin.sidebar.payments": "Payments Ledger",
    "admin.sidebar.hr": "HR & Operations",
    "admin.sidebar.accessControl": "Access Control",
    "admin.sidebar.rewards": "Rewards & Points",
    "admin.sidebar.inventoryLabel": "Inventory Mgmt",
    "admin.sidebar.ops": "Operations",
    "admin.sidebar.dashboard": "Dashboard",
    "admin.sidebar.inventory": "Inventory",
    "admin.sidebar.products": "Products",
    "admin.sidebar.reservations": "Reservations",
    "admin.sidebar.packagesCenter": "Packages Center",
    "admin.sidebar.analytics": "Analytics",
    "admin.sidebar.revenueReports": "Revenue Reports",
    "admin.sidebar.performance": "Performance",
    "admin.sidebar.system": "System",
    "admin.sidebar.finance": "Finance & Payouts",
    "admin.sidebar.agentRoles": "Agent Roles",
    "admin.sidebar.settings": "Platform Settings",
    "admin.sidebar.publicSite": "View Public Site",
    "admin.sidebar.aria": "Admin navigation",
    "admin.sidebar.toggle": "Collapse or expand sidebar",
    "admin.sidebar.openMenu": "Open navigation menu",
    "admin.sidebar.collapse": "Collapse sidebar",
    "admin.sidebar.expand": "Expand sidebar",
	"admin.sidebar.commandCenter": "Command Center",
    "admin.sidebar.invoice": "Invoice Generator",
    "admin.sidebar.packages": "Packages",
    "admin.sidebar.hotelOps": "Hotel & Payload Ops",
    "admin.sidebar.payments": "Payments Ledger",
    "admin.sidebar.hr": "HR & Operations",
    "admin.sidebar.accessControl": "Access Control",
    "admin.sidebar.rewards": "Rewards & Points",
    "admin.sidebar.inventoryLabel": "Inventory Mgmt",
    "admin.breadcrumb.home": "Danah",
    "admin.breadcrumb.admin": "Admin",
    "admin.breadcrumb.cmd": "Command Center",
    "admin.cmdTitle": "Command Center",
    "admin.cmd.placeholder": "Search bookings, clients, PNR, visa ID…",
    "admin.cmd.trigger": "Open command palette",
    "admin.cmd.empty": "No matching pages or actions.",
    "admin.cmd.pages": "Pages & Actions",
    "admin.liveSnapshot": "Live operational snapshot — <span id=\"live-date\">…</span>",
    "admin.exportReport": "Export Report",
    "admin.manualBooking": "Manual Booking",
    "admin.kpi.vsYesterday": "vs. yesterday",
    "admin.kpi.awaitingIssuance": "Awaiting issuance",
    "admin.kpi.revenue": "Revenue Today",
    "admin.kpi.pending": "Pending Bookings",
    "admin.kpi.visa": "Visa Queue",
    "admin.kpi.clients": "Active Clients",
    "admin.chart.revenueTitle": "Revenue Trend",
    "admin.chart.revenueSub": "Last 14 days",
    "admin.chart.7d": "7D",
    "admin.chart.14d": "14D",
    "admin.chart.30d": "30D",
    "admin.chart.typesTitle": "Bookings by Type",
    "admin.chart.typesSub": "Current month",
    "admin.chart.flights": "Flights",
    "admin.chart.visa": "Visa Services",
    "admin.chart.hotel": "Hotel Booking",
    "admin.chart.tours": "Tour Packages",
    "admin.chart.corp": "Corporate",
    "admin.table.id": "Booking ID",
    "admin.table.client": "Client",
    "admin.table.service": "Route / Service",
    "admin.table.amount": "Amount",
    "admin.table.agent": "Agent",
    "admin.table.status": "Status",
    "admin.table.date": "Date",
    "admin.table.showing": "Showing 1–5 of 34 bookings",
    "admin.tab.all": "All",
    "admin.tab.pending": "Pending",
    "admin.tab.urgent": "Urgent",
    "admin.tab.complete": "Complete",
    "admin.filter.all": "All Types",
    "admin.filter.flight": "Flight",
    "admin.filter.visa": "Visa",
    "admin.filter.hotel": "Hotel",
    "admin.filter.package": "Package",
    "admin.quick.title": "Quick Actions",
    "admin.quick.newBooking": "New Booking",
    "admin.quick.processVisa": "Process Visa",
    "admin.quick.addClient": "Add Client",
    "admin.quick.exportPDF": "Export PDF",
    "admin.quick.checkFlights": "Check Flights",
    "admin.quick.command": "Command ⌘K",
    "admin.activity.title": "Live Activity",
    "admin.visa.title": "Visa Pipeline",
    "admin.visa.subtitle": "Current processing stages",
    "admin.agents.title": "Agent Performance",
    "admin.agents.subtitle": "June 2026 · ranked by revenue generated",
    "admin.agents.month": "Month",
    "admin.agents.quarter": "Quarter",
    "admin.agents.year": "Year",
    "admin.signOut": "Sign Out",
    "admin.cmd.quickActions": "Quick Actions",
    "admin.cmd.newBooking":   "New Manual Booking",
    "admin.cmd.visa":         "Process Visa Application",
    "admin.cmd.addClient":   "Register New Client",
    "admin.cmd.export":      "Export Report",
    "admin.cmd.support":     "Open Support Ticket",
    "admin.cmd.recent":      "Recent Bookings",
    "admin.cmd.navigate":    "Navigate",
    "admin.cmd.open":        "Open",
    "admin.cmd.close":       "Close",
    "admin.notif.title":     "Notifications",
    "admin.notif.markRead":  "Mark all read",
    "admin.notif.viewAll":   "View all notifications →",
    "admin.notif.bookings":  "New booking requests awaiting review",
    "admin.notif.support":   "Support tickets needing a reply",
    "admin.notif.payments":  "Payment ledger activity",
    "admin.notif.markedRead": "All notifications marked as read.",
    "admin.theme.toggle":    "Toggle theme",
    "admin.action.view":     "View",
    "admin.action.approve":  "Approve",
    "admin.action.delete":   "Delete",
    "admin.bookingDetails.title":  "Booking details",
    "admin.bookingDetails.email":  "Email",
    "admin.bookingDetails.source": "Source",
    "admin.inventory.title": "Inventory Management",
    "admin.inventory.addBtn": "Add New Item",
    "admin.inventory.formTitle": "Add Inventory Item",
    "admin.inventory.type": "Type",
    "admin.inventory.flight": "Flight",
    "admin.inventory.package": "Package",
    "admin.inventory.status": "Status",
    "admin.inventory.active": "Active",
    "admin.inventory.inactive": "Inactive",
    "admin.inventory.airline": "Airline",
    "admin.inventory.flightNumber": "Flight Number",
    "admin.inventory.origin": "Origin",
    "admin.inventory.destination": "Destination",
    "admin.inventory.departure": "Departure (ISO)",
    "admin.inventory.arrival": "Arrival (ISO)",
    "admin.inventory.baseFare": "Base Fare (SAR)",
    "admin.inventory.tax": "Tax (SAR)",
    "admin.inventory.total": "Total (SAR)",
    "admin.inventory.logo": "Airline Logo URL",
    "admin.inventory.cancel": "Cancel",
    "admin.inventory.save": "Save",
    "admin.inventory.id": "ID",
    "admin.inventory.route": "Route",
    "admin.inventory.fare": "Fare",
    "admin.inventory.actions": "Actions",
    "admin.packagesCenter.searchPlaceholder": "Search by title, airline, or route...",
    "admin.packagesCenter.title": "Packages Center",
    "admin.packagesCenter.sourceAll": "All Sources",
    "admin.packagesCenter.sourceInventory": "Inventory",
    "admin.packagesCenter.sourceProducts": "Product Room",
    "admin.packagesCenter.addBtn": "Add Package",
    "admin.packagesCenter.formTitle": "Add Package",
    "admin.packagesCenter.titleRoute": "Title / Route",
    "admin.packagesCenter.titleRoutePlaceholder": "e.g. Riyadh → Dubai or Premium All-Inclusive",
    "admin.packagesCenter.airline": "Airline / Carrier",
    "admin.packagesCenter.airlinePlaceholder": "Emirates / Saudia",
    "admin.packagesCenter.flight": "Flight Number",
    "admin.packagesCenter.flightPlaceholder": "EK800",
    "admin.packagesCenter.origin": "Origin",
    "admin.packagesCenter.originPlaceholder": "RUH",
    "admin.packagesCenter.destination": "Destination",
    "admin.packagesCenter.destinationPlaceholder": "DXB",
    "admin.packagesCenter.baseFare": "Base Fare (SAR)",
    "admin.packagesCenter.baseFarePlaceholder": "3750.00",
    "admin.packagesCenter.tax": "Tax (SAR)",
    "admin.packagesCenter.taxPlaceholder": "142.00",
    "admin.packagesCenter.total": "Total (SAR)",
    "admin.packagesCenter.totalPlaceholder": "4312.50",
    "admin.packagesCenter.image": "Image URL",
    "admin.packagesCenter.imagePlaceholder": "/media/airlines/ek.png",
    "admin.packagesCenter.features": "Features / Description",
    "admin.packagesCenter.featuresPlaceholder": "5-Star Resort, Safari, etc.",
    "admin.packagesCenter.cancel": "Cancel",
    "admin.packagesCenter.save": "Save",
    "admin.packagesCenter.source": "Source",
    "admin.packagesCenter.actions": "Actions",
    "admin.packagesCenter.loading": "Loading...",
    "admin.sidebar.credentials": "Credentials",
    "admin.credentials.title": "Credentials Manager",
    "admin.credentials.addBtn": "Add Credential",
    "admin.credentials.formTitle": "Add Credential",
    "admin.credentials.name": "Credential Name",
    "admin.credentials.file": "Upload File",
    "admin.credentials.cancel": "Cancel",
    "admin.credentials.save": "Save",
    "admin.credentials.type": "Type",
    "admin.credentials.preview": "Preview",
    "admin.credentials.actions": "Actions",
    "admin.kpi.todayRevenue": "Today's revenue",
    "admin.dept.command": "Command & Analytics",
    "admin.dept.bookings": "Bookings & Fulfillment",
    "admin.dept.catalog": "Catalog & Pricing",
    "admin.dept.finance": "Finance & Ledger",
    "admin.dept.b2b": "B2B & Support",
    "admin.dept.system": "System & Audit",
    "admin.nav.soon": "Soon",
    "admin.sidebar.visaVault": "Visa Vault",
    "admin.sidebar.umrahGroups": "Umrah & Ziyarah",
    "admin.sidebar.suppliers": "Suppliers & DMCs",
    "admin.sidebar.supportTickets": "Support Tickets",
    "admin.sidebar.analyticsReports": "Analytics & Reports",
    "admin.sidebar.liveOps": "Live Ops Monitor",
    "admin.sidebar.refunds": "Refunds & Voids",
    "admin.sidebar.reconciliation": "Reconciliation",
    "admin.sidebar.corporate": "Corporate Accounts",
    "admin.sidebar.agents": "Travel Agents (B2B)",
    "admin.sidebar.auditTrail": "Audit Trail",
    "admin.visa.title": "Visa & Document Vault",
    "admin.visa.subtitle": "Passport, national ID and visa submissions with expiry tracking.",
    "admin.visa.traveler": "Traveler",
    "admin.visa.passport": "Passport / ID",
    "admin.visa.nationality": "Nationality",
    "admin.visa.visaType": "Visa Type",
    "admin.visa.expiry": "Expiry",
    "admin.visa.status": "Status",
    "admin.visa.actions": "Actions",
    "admin.visa.approve": "Approve",
    "admin.visa.reject": "Reject",
    "admin.visa.valid": "Valid",
    "admin.visa.expiring": "Expiring",
    "admin.visa.expired": "Expired",
    "admin.visa.pending": "Pending",
    "admin.visa.approved": "Approved",
    "admin.visa.rejected": "Rejected",
    "admin.visa.total": "Total documents",
    "admin.visa.awaitingReview": "Awaiting review",
    "admin.visa.expiringSoon": "Expiring in 30 days",
    "admin.visa.loading": "Loading visa documents…",
    "admin.visa.empty": "No visa or document submissions found.",
    "admin.support.title": "Support Tickets",
    "admin.support.subtitle": "Customer and agent conversations triaged by priority.",
    "admin.support.subject": "Subject",
    "admin.support.requester": "Requester",
    "admin.support.priority": "Priority",
    "admin.support.status": "Status",
    "admin.support.updated": "Updated",
    "admin.support.reply": "Reply",
    "admin.support.replyTitle": "Reply to Ticket",
    "admin.support.message": "Message",
    "admin.support.send": "Send Reply",
    "admin.support.cancel": "Cancel",
    "admin.support.loading": "Loading tickets…",
    "admin.support.empty": "No support tickets found.",
    "admin.support.open": "Open",
    "admin.support.pending": "Pending",
    "admin.support.resolved": "Resolved",
    "admin.support.low": "Low",
    "admin.support.normal": "Normal",
    "admin.support.high": "High",
    "admin.support.urgent": "Urgent",
    "admin.support.openCount": "Open tickets",
    "admin.support.urgentCount": "Urgent",
    "admin.support.resolvedCount": "Resolved",
    "admin.suppliers.title": "Suppliers & DMCs",
    "admin.suppliers.subtitle": "Airlines, hotels and destination management companies by booking stage.",
    "admin.suppliers.name": "Supplier",
    "admin.suppliers.type": "Type",
    "admin.suppliers.stage": "Stage",
    "admin.suppliers.contact": "Contact",
    "admin.suppliers.amount": "Amount (SAR)",
    "admin.suppliers.updated": "Updated",
    "admin.suppliers.loading": "Loading supplier pipeline…",
    "admin.suppliers.empty": "No suppliers registered yet.",
    "admin.suppliers.requested": "Requested",
    "admin.suppliers.quoted": "Quoted",
    "admin.suppliers.optioned": "Optioned",
    "admin.suppliers.confirmed": "Confirmed",
    "admin.suppliers.paid": "Paid",
    "admin.suppliers.airline": "Airline",
    "admin.suppliers.hotel": "Hotel",
    "admin.suppliers.dmc": "DMC",
    "admin.umrah.title": "Umrah & Ziyarah Groups",
    "admin.umrah.subtitle": "KSA group departures, Nusuk permits, hotel assignments and transport manifests.",
    "admin.umrah.group": "Group / Departure",
    "admin.umrah.departure": "Departure",
    "admin.umrah.return": "Return",
    "admin.umrah.pilgrims": "Pilgrims",
    "admin.umrah.nusuk": "Nusuk Permits",
    "admin.umrah.makkahHotel": "Makkah Hotel",
    "admin.umrah.madinahHotel": "Madinah Hotel",
    "admin.umrah.transport": "Transport",
    "admin.umrah.manifest": "Manifest",
    "admin.umrah.loading": "Loading Umrah groups…",
    "admin.umrah.empty": "No Umrah group departures found.",
    "admin.umrah.groups": "Active groups",
    "admin.umrah.pilgrimTotal": "Pilgrims booked",
    "admin.umrah.permitsIssued": "Permits issued",
    "admin.umrah.pendingPermits": "Permits outstanding",
    "admin.umrah.manifestTitle": "Transport Manifest",
    "admin.umrah.close": "Close",
    "admin.visa.refresh": "Refresh",
    "admin.visa.all": "All",
    "admin.visa.subtitleShort": "Passports, IDs and visas on file",
    "admin.visa.awaitingReviewSub": "Submitted and not yet actioned",
    "admin.visa.expiringSoonSub": "Includes already-expired documents",
    "admin.support.refresh": "Refresh",
    "admin.support.all": "All",
    "admin.support.allPriorities": "All priorities",
    "admin.support.actions": "Actions",
    "admin.suppliers.refresh": "Refresh",
    "admin.suppliers.pipeline": "Supplier pipeline",
    "admin.suppliers.allTypes": "All types",
    "admin.umrah.refresh": "Refresh",
    "admin.umrah.addGroup": "Add Departure",
    "admin.umrah.departures": "Departures",
    "admin.umrah.cancel": "Cancel",
    "admin.umrah.save": "Save Departure",
    "footer.desc": "Your trusted travel partner in downtown Riyadh since 2016 — connecting Saudi Arabia to the world through exceptional service and unbeatable value.",
    "footer.services": "Services",
    "footer.booking": "Flight Booking",
    "footer.visa": "Visa Services",
    "footer.tours": "Tour Packages",
    "footer.hotel": "Hotel Booking",
    "footer.corp": "Corporate Travel",
    "footer.reservations": "Reservations",
    "footer.topDests": "Top Destinations",
    "footer.newsletter": "Stay in the Loop",
    "footer.newsletter_desc": "Subscribe for exclusive deals, early-bird offers, and travel inspiration delivered directly to your inbox.",
    "footer.subscribe": "Subscribe",
    "footer.nospam": "No spam, ever. Unsubscribe at any time.",
    "footer.sta": "STA Licensed",
    "footer.iata": "IATA Accredited",
    "footer.ssl": "SSL Secured",
    "footer.copy": "© 2026 Danah Abdullah Al-Dera for Trading. All rights reserved. | Trade Record: 7053951054",
    "footer.privacy": "Privacy Policy",
    "footer.terms": "Terms of Service",
    "footer.cookies": "Cookie Policy",
    "footer.hq": "Head Office: Riyadh, Central Region",
    "footer.cr": "Commercial Register: 7053951054",
    "admin.sidebar.pricingMarkup": "Pricing & Markup",
    "admin.sidebar.refundsDisputes": "Refunds & Disputes",
    "admin.sidebar.marginLedger": "Margin Ledger",
    "admin.sidebar.b2bAgents": "B2B Agents",
    "admin.pricing.title": "Pricing & Markup Rules",
    "admin.pricing.subtitle": "Dynamic markup by B2C/B2B channel and travel category, with promo and coupon codes.",
    "admin.pricing.refresh": "Refresh",
    "admin.pricing.activeRules": "Active markup rules",
    "admin.pricing.avgB2c": "Avg. B2C markup",
    "admin.pricing.avgB2b": "Avg. B2B markup",
    "admin.pricing.activeCoupons": "Active coupons",
    "admin.pricing.tabMarkup": "Markup Rules",
    "admin.pricing.tabCoupons": "Promo & Coupons",
    "admin.pricing.channel": "Channel",
    "admin.pricing.b2c": "B2C — Retail",
    "admin.pricing.b2b": "B2B — Trade",
    "admin.pricing.category": "Travel category",
    "admin.pricing.catFlight": "Flight",
    "admin.pricing.catHotel": "Hotel",
    "admin.pricing.catVisa": "Visa",
    "admin.pricing.catPackage": "Package",
    "admin.pricing.catUmrah": "Umrah & Ziyarah",
    "admin.pricing.catTransport": "Transport",
    "admin.pricing.markupValue": "Markup %",
    "admin.pricing.note": "Note",
    "admin.pricing.addRule": "Add rule",
    "admin.pricing.status": "Status",
    "admin.pricing.actions": "Actions",
    "admin.pricing.loadingRules": "Loading markup rules…",
    "admin.pricing.emptyRules": "No markup rules yet.",
    "admin.pricing.code": "Code",
    "admin.pricing.discountType": "Discount type",
    "admin.pricing.percent": "Percent",
    "admin.pricing.fixed": "Fixed SAR",
    "admin.pricing.value": "Value",
    "admin.pricing.expiry": "Expiry",
    "admin.pricing.usageLimit": "Usage limit",
    "admin.pricing.createCoupon": "Create coupon",
    "admin.pricing.discount": "Discount",
    "admin.pricing.usage": "Usage",
    "admin.pricing.loadingCoupons": "Loading coupons…",
    "admin.pricing.emptyCoupons": "No promo codes yet.",
    "admin.refunds.title": "Refunds & Disputes",
    "admin.refunds.subtitle": "Cancellation penalties, credit notes and the refund approval queue.",
    "admin.refunds.refresh": "Refresh",
    "admin.refunds.kpiPending": "Pending refunds",
    "admin.refunds.kpiRequested": "Amount requested",
    "admin.refunds.kpiApproved": "Approved",
    "admin.refunds.kpiDisputed": "In dispute",
    "admin.refunds.calcTitle": "Cancellation penalty calculator",
    "admin.refunds.calcBadge": "ZATCA-aligned tiers",
    "admin.refunds.bookingAmount": "Booking amount (SAR)",
    "admin.refunds.daysBefore": "Days before departure",
    "admin.refunds.serviceType": "Service type",
    "admin.refunds.calculate": "Calculate",
    "admin.refunds.penaltyPct": "Penalty rate",
    "admin.refunds.penaltyAmount": "Penalty",
    "admin.refunds.vatOnPenalty": "VAT (15%)",
    "admin.refunds.refundable": "Refundable to client",
    "admin.refunds.calcNote": "Tiers: 30+ days 10%, 14-29 days 25%, 7-13 days 50%, under 7 days 100%. VAT is charged on the penalty, not the refund.",
    "admin.refunds.all": "All",
    "admin.refunds.pending": "Pending",
    "admin.refunds.approved": "Approved",
    "admin.refunds.disputed": "Disputed",
    "admin.refunds.client": "Client",
    "admin.refunds.booking": "Booking",
    "admin.refunds.amount": "Amount",
    "admin.refunds.reason": "Reason",
    "admin.refunds.status": "Status",
    "admin.refunds.actions": "Actions",
    "admin.refunds.loading": "Loading refund queue…",
    "admin.refunds.empty": "No refund requests found.",
    "admin.refunds.creditNote": "Issue credit note",
    "admin.refunds.creditAmount": "Credit amount (SAR)",
    "admin.refunds.creditNoteText": "Note",
    "admin.refunds.creditNotePlaceholder": "Credit valid for 12 months against future bookings.",
    "admin.refunds.cancel": "Cancel",
    "admin.refunds.issue": "Issue credit note",
    "admin.finance.title": "Finance & Margin Ledger",
    "admin.finance.subtitle": "Reconciles incoming client payments against supplier payables and 15% KSA VAT.",
    "admin.finance.periodAll": "All time",
    "admin.finance.period30": "Last 30 days",
    "admin.finance.period90": "Last 90 days",
    "admin.finance.period365": "Last 12 months",
    "admin.finance.refresh": "Refresh",
    "admin.finance.incoming": "Client payments received",
    "admin.finance.outgoing": "Supplier payables",
    "admin.finance.margin": "Gross margin",
    "admin.finance.vat": "VAT liability (15%)",
    "admin.finance.vatNote": "Estimated on margin — confirm with ZATCA filing",
    "admin.finance.ledger": "Reconciliation ledger",
    "admin.finance.reference": "Reference",
    "admin.finance.source": "Source",
    "admin.finance.incomingCol": "Incoming",
    "admin.finance.outgoingCol": "Outgoing",
    "admin.finance.marginCol": "Margin",
    "admin.finance.vatCol": "VAT 15%",
    "admin.finance.netCol": "Net",
    "admin.finance.loading": "Building reconciliation ledger…",
    "admin.finance.empty": "No reconciled rows for this period.",
    "admin.finance.disclaimer": "Figures are derived from the payments and suppliers collections and are indicative only. Server-side validation remains the source of truth for any statutory filing.",
    "admin.b2b.title": "B2B Agents & Partners",
    "admin.b2b.subtitle": "Sub-agent and corporate travel partner accounts with credit limits, wallets and commission tiers.",
    "admin.b2b.refresh": "Refresh",
    "admin.b2b.addAgent": "Add agent",
    "admin.b2b.kpiAgents": "Active accounts",
    "admin.b2b.kpiCredit": "Total credit granted",
    "admin.b2b.kpiWallet": "Wallet balances",
    "admin.b2b.kpiCommission": "Avg. commission",
    "admin.b2b.newAgent": "New B2B account",
    "admin.b2b.name": "Account name",
    "admin.b2b.type": "Type",
    "admin.b2b.subAgent": "Sub-agent",
    "admin.b2b.corporate": "Corporate",
    "admin.b2b.tier": "Commission tier",
    "admin.b2b.silver": "Silver — 3%",
    "admin.b2b.gold": "Gold — 5%",
    "admin.b2b.platinum": "Platinum — 7%",
    "admin.b2b.creditLimit": "Credit limit (SAR)",
    "admin.b2b.email": "Contact email",
    "admin.b2b.accounts": "Partner accounts",
    "admin.b2b.allTypes": "All types",
    "admin.b2b.wallet": "Wallet balance",
    "admin.b2b.status": "Status",
    "admin.b2b.actions": "Actions",
    "admin.b2b.loading": "Loading partner accounts…",
    "admin.b2b.empty": "No partner accounts yet.",
    "admin.b2b.topupTitle": "Top up wallet",
    "admin.b2b.topupAmount": "Amount (SAR)",
    "admin.b2b.topupConfirm": "Credit wallet",
    "admin.b2b.cancel": "Cancel",
    "admin.sidebar.itineraryBuilder": "Itinerary Builder",
    "admin.sidebar.cmsContent": "CMS Content",
    "admin.sidebar.integrationsAudit": "Integrations & Audit",
    "admin.itinerary.title": "Itinerary & Quote Builder",
    "admin.itinerary.subtitle": "Bespoke VIP and multi-leg itineraries priced and converted into booking requests.",
    "admin.itinerary.refresh": "Refresh",
    "admin.itinerary.newQuote": "New quote",
    "admin.itinerary.kpiTotal": "Total quotes",
    "admin.itinerary.kpiDraft": "Draft quotes",
    "admin.itinerary.kpiConverted": "Converted",
    "admin.itinerary.kpiValue": "Quoted value",
    "admin.itinerary.builder": "Quote builder",
    "admin.itinerary.builderBadge": "Multi-leg · VIP / bespoke",
    "admin.itinerary.clientName": "Client name",
    "admin.itinerary.clientEmail": "Client email",
    "admin.itinerary.tier": "Tier",
    "admin.itinerary.vip": "VIP",
    "admin.itinerary.bespoke": "Bespoke",
    "admin.itinerary.corporate": "Corporate",
    "admin.itinerary.pax": "Pax",
    "admin.itinerary.markup": "Markup %",
    "admin.itinerary.legs": "Flight legs",
    "admin.itinerary.addLeg": "Add leg",
    "admin.itinerary.leg": "Leg",
    "admin.itinerary.from": "From",
    "admin.itinerary.to": "To",
    "admin.itinerary.carrier": "Carrier",
    "admin.itinerary.date": "Date",
    "admin.itinerary.fare": "Fare (SAR)",
    "admin.itinerary.services": "Hotels & services",
    "admin.itinerary.subtotal": "Subtotal",
    "admin.itinerary.markupValue": "Markup",
    "admin.itinerary.vat": "VAT 15%",
    "admin.itinerary.total": "Total",
    "admin.itinerary.reset": "Reset",
    "admin.itinerary.saveQuote": "Save quote",
    "admin.itinerary.saved": "Saved quotes",
    "admin.itinerary.client": "Client",
    "admin.itinerary.legsCol": "Legs",
    "admin.itinerary.status": "Status",
    "admin.itinerary.actions": "Actions",
    "admin.itinerary.loading": "Loading saved quotes…",
    "admin.itinerary.empty": "No saved quotes yet.",
    "admin.analytics.title": "Analytics & MIS Reports",
    "admin.analytics.subtitle": "Executive reporting across payments, reservations and B2B agents.",
    "admin.analytics.export": "Export CSV",
    "admin.analytics.run": "Run report",
    "admin.analytics.filters": "Report parameters",
    "admin.analytics.from": "From date",
    "admin.analytics.to": "To date",
    "admin.analytics.vertical": "Vertical",
    "admin.analytics.allVerticals": "All verticals",
    "admin.analytics.allTime": "All time",
    "admin.analytics.kpiRevenue": "Net revenue",
    "admin.analytics.kpiBookings": "Bookings",
    "admin.analytics.kpiAgents": "B2B contributors",
    "admin.analytics.kpiAov": "Avg. booking value",
    "admin.analytics.byVertical": "Revenue by vertical",
    "admin.analytics.verticalCol": "Vertical",
    "admin.analytics.countCol": "Bookings",
    "admin.analytics.revenueCol": "Revenue",
    "admin.analytics.shareCol": "Share",
    "admin.analytics.loading": "Building report…",
    "admin.analytics.byAgent": "Top B2B agents",
    "admin.analytics.agentCol": "Agent",
    "admin.analytics.tierCol": "Tier",
    "admin.analytics.creditCol": "Credit",
    "admin.analytics.empty": "No bookings in this range.",
    "admin.analytics.emptyAgents": "No B2B agents found.",
    "admin.analytics.disclaimer": "Aggregates are computed client-side from the payments, reservations and b2b_agents collections. Figures are indicative; server-side validation remains authoritative.",
    "admin.cms.title": "CMS Content",
    "admin.cms.subtitle": "Bilingual banners, destinations, FAQs and travel guides for the public site.",
    "admin.cms.refresh": "Refresh",
    "admin.cms.newEntry": "New entry",
    "admin.cms.kpiTotal": "Total entries",
    "admin.cms.kpiPublished": "Published",
    "admin.cms.kpiDraft": "Draft",
    "admin.cms.kpiMissingAr": "Missing Arabic",
    "admin.cms.editor": "Content editor",
    "admin.cms.editorBadge": "English + Arabic",
    "admin.cms.type": "Content type",
    "admin.cms.banner": "Banner",
    "admin.cms.destination": "Destination",
    "admin.cms.faq": "FAQ",
    "admin.cms.guide": "Travel guide",
    "admin.cms.slug": "Slug / key",
    "admin.cms.image": "Image URL",
    "admin.cms.status": "Status",
    "admin.cms.published": "Published",
    "admin.cms.draft": "Draft",
    "admin.cms.titleEn": "Title (English)",
    "admin.cms.titleAr": "Title (Arabic)",
    "admin.cms.bodyEn": "Body (English)",
    "admin.cms.bodyAr": "Body (Arabic)",
    "admin.cms.cancel": "Cancel",
    "admin.cms.save": "Save entry",
    "admin.cms.all": "All",
    "admin.cms.actions": "Actions",
    "admin.cms.loading": "Loading content…",
    "admin.cms.empty": "No content entries yet.",
    "admin.integrations.title": "Integrations & Audit",
    "admin.integrations.subtitle": "Service health, RBAC role matrix and immutable admin activity logs.",
    "admin.integrations.refresh": "Refresh",
    "admin.integrations.amadeus": "Amadeus GDS",
    "admin.integrations.amadeusSub": "Flight search & PNR",
    "admin.integrations.moyasar": "Moyasar webhooks",
    "admin.integrations.moyasarSub": "Invoice payment callbacks",
    "admin.integrations.auditFeed": "Audit feed",
    "admin.integrations.auditFeedSub": "Last logged admin action",
    "admin.integrations.eventCount": "Events loaded",
    "admin.integrations.eventCountSub": "From audit_logs",
    "admin.integrations.rbac": "RBAC role matrix",
    "admin.integrations.rbacBadge": "Read-only reference",
    "admin.integrations.capability": "Capability",
    "admin.integrations.superAdmin": "Super admin",
    "admin.integrations.adminRole": "Admin",
    "admin.integrations.agentRole": "Agent",
    "admin.integrations.supportRole": "Support",
    "admin.integrations.auditTrail": "Immutable admin activity",
    "admin.integrations.actor": "Actor",
    "admin.integrations.action": "Action",
    "admin.integrations.target": "Target",
    "admin.integrations.when": "When",
    "admin.integrations.loading": "Loading audit trail…",
    "admin.integrations.empty": "No audit events recorded yet.",
    "admin.integrations.capDashboard": "View command dashboard",
    "admin.integrations.capBookings": "Manage bookings",
    "admin.integrations.capRefunds": "Approve refunds",
    "admin.integrations.capPricing": "Edit pricing rules",
    "admin.integrations.capB2b": "Manage B2B agents",
    "admin.integrations.capUsers": "Manage users & roles",
    "admin.integrations.capAudit": "View audit trail",
    "admin.integrations.capSettings": "Platform settings",
    "admin.payments.title": "Payment Gateway & Ledger Control",
    "admin.payments.subtitle": "SNB ePay / Moyasar (as the SNB-approved PSP) captures, pending checkouts and the transaction ledger.",
    "admin.payments.refresh": "Refresh Ledger",
    "admin.payments.captured": "Captured Revenue",
    "admin.payments.capturedSub": "Verified gateway captures",
    "admin.payments.pending": "Pending Checkouts",
    "admin.payments.pendingSub": "Active gateway sessions",
    "admin.payments.totalTx": "Total Transactions",
    "admin.payments.totalTxSub": "Gateway audit log entries",
    "admin.payments.all": "All Logs",
    "admin.payments.capturedTab": "Captured",
    "admin.payments.pendingTab": "Pending",
    "admin.payments.orderRef": "Order Reference",
    "admin.payments.clientUid": "Client UID",
    "admin.payments.amount": "Amount",
    "admin.payments.status": "Gateway Status",
    "admin.payments.createdAt": "Created At",
    "admin.payments.actions": "Actions",
    "admin.payments.loading": "Scanning transaction ledger…",
    "admin.payments.empty": "No transaction logs match the current filter.",
    "admin.payments.error": "Failed to fetch payment records from Firestore.",
    "admin.catalog.titleEn": "Title (English)",
    "admin.catalog.titleAr": "Title (Arabic)",
    "admin.catalog.category": "Category",
    "admin.catalog.package": "Package",
    "admin.catalog.hotel": "Hotel",
    "admin.catalog.umrah": "Umrah",
    "admin.catalog.offer": "Offer",
    "admin.catalog.flight": "Flight",
    "admin.catalog.featured": "Featured",
    "admin.catalog.status": "Status",
    "admin.catalog.active": "Active",
    "admin.catalog.inactive": "Inactive",
    "admin.catalog.destination": "Destination",
    "admin.catalog.duration": "Duration",
    "admin.catalog.image": "Image URL",
    "admin.catalog.airlineCode": "Airline Code (IATA)",
    "admin.catalog.airlineLogo": "Airline Logo URL",
    "admin.products.title": "Product Management",
    "admin.products.addBtn": "Add Product",
    "admin.products.formTitle": "Add Product",
    "admin.products.prodTitle": "Title (English)",
    "admin.products.tagline": "Tagline",
    "admin.products.airline": "Airline",
    "admin.products.flightCode": "Flight / Package Code",
    "admin.products.dateDesc": "Date / Description",
    "admin.products.image": "Image URL",
    "admin.products.baseFare": "Base Fare (SAR)",
    "admin.products.tax": "Tax (SAR)",
    "admin.products.total": "Total (SAR)",
    "admin.products.features": "Features (comma-separated)",
    "admin.products.cancel": "Cancel",
    "admin.products.save": "Save",
    "admin.products.colTitle": "Title",
    "admin.products.colAirline": "Airline",
    "admin.products.colFlight": "Flight",
    "admin.products.colDate": "Date",
    "admin.products.colTotal": "Total",
    "admin.products.colActions": "Actions",
    "admin.products.loading": "Loading...",
    "admin.breadcrumb.hr": "HR",
    "admin.credentials.loading": "Loading documents...",
    "admin.hr.tabs.audit": "Immutable Audit Trail",
    "admin.hr.tabs.candidates": "Candidate Pipeline",
    "admin.hr.tabs.dispatch": "Support & Booking Dispatch",
    "admin.hr.title": "HR Operations & Task Command",
    "admin.invoice.labels.clientName": "Client Name / Business",
    "admin.invoice.sections.clientDetails": "Client Details",
    "admin.reservations.actions": "Actions",
    "admin.reservations.date": "Date / Urgency",
    "admin.reservations.email": "Contact Info",
    "admin.reservations.loading": "Loading...",
    "admin.reservations.name": "Name / Client",
    "admin.reservations.status": "Status",
    "admin.reservations.target": "Target / Destination",
    "admin.reservations.title": "Reservation Requests",
    "admin.rewards.title": "Danah Points & Rewards",
    "admin.sidebar.access": "Access Control",
    "admin.users.tabs.admins": "Admins",
    "admin.users.tabs.all": "All Users",
    "admin.users.tabs.clients": "Clients",
    "admin.users.title": "User & Access Management",
    "footer.placeholder": "Enter your email address…",
  },
    "admin.locale": "en-US",
    "admin.common.operationFailed": "Operation Failed",
    "admin.common.na": "N/A",
    "admin.action.edit": "Edit",
    "admin.action.error": "Error",
    "admin.action.refresh": "Refresh",
    "admin.action.close": "Close",
    "admin.status.open": "Open",
    "admin.status.in_progress": "In Progress",
    "admin.status.resolved": "Resolved",
    "admin.status.escalated": "Escalated",
    "admin.status.new": "New",
    "admin.status.contacted": "Contacted",
    "admin.status.review": "Review",
    "admin.status.pending": "Pending",
    "admin.status.approved": "Approved",
    "admin.status.rejected": "Rejected",
    "admin.status.active": "Active",
    "admin.status.suspended": "Suspended",
    "admin.status.draft": "Draft",
    "admin.status.processing": "Processing",
    "admin.status.confirmed": "Confirmed",
    "admin.status.captured": "Captured",
    "admin.status.authorized": "Authorized",
    "admin.status.paid": "Paid",
    "admin.status.refunded": "Refunded",
    "admin.status.partially_refunded": "Partially Refunded",
    "admin.status.failed": "Failed",
    "admin.status.cancelled": "Cancelled",
    "admin.status.issued": "Issued",
    "admin.status.unknown": "Unknown",
    "admin.status.inactive": "Inactive",
    "admin.status.completed": "Completed",
    "admin.status.authorised": "Authorised",
    "admin.type.flight": "Flight",
    "admin.type.visa": "Visa",
    "admin.type.hotel": "Hotel",
    "admin.type.package": "Package",
    "admin.type.passport": "Passport",
    "admin.type.inventory": "Inventory",
    "admin.type.corporate": "Corporate",
    "admin.type.umrah": "Umrah",
    "admin.type.offer": "Offer",
    "admin.type.transport": "Transport",
    "admin.time.minutesAgo": "{n}m ago",
    "admin.time.hoursAgo": "{n}h ago",
    "admin.time.daysAgo": "{n}d ago",
    "admin.users.subtitle": "Manage platform roles, grant administrator privileges, and control account status.",
    "admin.users.searchPlaceholder": "Search name, email, UID...",
    "admin.users.refresh": "Refresh Users",
    "admin.users.colUser": "User",
    "admin.users.colRole": "Role",
    "admin.users.colStatus": "Status",
    "admin.users.colUid": "User ID (UID)",
    "admin.users.colJoined": "Joined Date",
    "admin.users.colActions": "Access Control Actions",
    "admin.users.loading": "Loading users...",
    "admin.users.tabs.staff": "Staff",
    "admin.users.tabs.agents": "Agents",
    "admin.users.role.admin": "Admin",
    "admin.users.role.staff": "Staff",
    "admin.users.role.agent": "Agent",
    "admin.users.role.customer": "Customer",
    "admin.users.status.active": "Active",
    "admin.users.status.suspended": "Suspended",
    "admin.users.you": "You",
    "admin.users.unnamed": "Unnamed User",
    "admin.users.noEmail": "No email attached",
    "admin.users.empty": "No users found matching filter.",
    "admin.users.fetching": "Fetching directory...",
    "admin.users.error": "Error loading users. Ensure Admin permissions are granted.",
    "admin.users.activeSession": "Active Session",
    "admin.users.promoteAdmin": "Promote to Admin",
    "admin.users.revokeAdmin": "Revoke Admin Role",
    "admin.users.suspend": "Suspend Account",
    "admin.users.reactivate": "Reactivate User",
    "admin.users.confirmPromote": "Are you sure you want to grant Admin privileges to this user?",
    "admin.users.confirmRevoke": "Are you sure you want to revoke Admin privileges from this user?",
    "admin.users.confirmSuspend": "Are you sure you want to suspend this user account?",
    "admin.users.confirmReactivate": "Are you sure you want to reactivate this user account?",
    "admin.users.confirmRoleChange": "Change this user role to {role}?",
    "admin.users.roleUpdated": "Role Updated",
    "admin.users.roleUpdatedMsg": "User is now assigned as {role}.",
    "admin.users.updateFailed": "Update Failed",
    "admin.users.roleUpdateFailed": "Permission denied or role update failed. Verify your admin status.",
    "admin.users.statusChanged": "Account Status Changed",
    "admin.users.statusChangedMsg": "User status changed to {status}.",
    "admin.users.statusUpdateFailed": "Permission denied or status update failed.",
    "admin.users.roleSelectAria": "Assign role",
    "admin.credentials.namePlaceholder": "e.g. IATA License, Commercial Register",
    "admin.credentials.upload": "Upload",
    "admin.credentials.emptyTitle": "No credentials uploaded yet",
    "admin.credentials.emptyDesc": "Click \"Add Credential\" to upload licenses or documents.",
    "admin.credentials.typeImage": "Image",
    "admin.credentials.typeDocument": "Document",
    "admin.credentials.view": "View",
    "admin.credentials.confirmDelete": "Delete credential: \"{name}\"? This cannot be undone.",
    "admin.credentials.loadError": "Failed to load credentials from server.",
    "admin.credentials.uploading": "Uploading...",
    "admin.credentials.uploadError": "Failed to upload credential.",
    "admin.hotels.breadcrumb": "Hotel & Reservation Command",
    "admin.hotels.title": "Hotel & Reservation Command",
    "admin.hotels.subtitle": "Manage live KSA hotel inventory, geolocation coordinates, and Master Payload dropdowns.",
    "admin.hotels.addBtn": "Add KSA Hotel",
    "admin.hotels.masterTitle": "Master Payload Configuration",
    "admin.hotels.masterDesc": "Update global options dynamically injected into public reservation forms.",
    "admin.hotels.destinationsLabel": "Destinations (Comma Separated)",
    "admin.hotels.destinationsPlaceholder": "Riyadh, Jeddah, AlUla, Makkah, Madinah",
    "admin.hotels.packagesLabel": "Package Types (Comma Separated)",
    "admin.hotels.packagesPlaceholder": "Economy, Business, Premium, Custom",
    "admin.hotels.budgetsLabel": "Budget Tiers (Comma Separated)",
    "admin.hotels.budgetsPlaceholder": "<2000, 2000-5000, 5000-10000, >20000",
    "admin.hotels.commitBtn": "Commit Master Payload",
    "admin.hotels.inventoryTitle": "Active KSA Hotel Inventory",
    "admin.hotels.countSuffix": "Hotels Tracked",
    "admin.hotels.countBadge": "{count} Hotels Tracked",
    "admin.hotels.colName": "Hotel Name",
    "admin.hotels.colCity": "City (KSA)",
    "admin.hotels.colDistrict": "District",
    "admin.hotels.colPrice": "Price / Night",
    "admin.hotels.colCoords": "Coordinates (Lat, Lng)",
    "admin.hotels.colStatus": "Status",
    "admin.hotels.colActions": "Actions",
    "admin.hotels.loading": "Syncing with Firestore inventory...",
    "admin.hotels.empty": "No hotel nodes deployed in database.",
    "admin.hotels.error": "Telemetry offline. Could not load hotels.",
    "admin.hotels.modalTitle": "Register New KSA Hotel",
    "admin.hotels.nameLabel": "Hotel Name",
    "admin.hotels.namePlaceholder": "e.g. Ritz-Carlton Riyadh",
    "admin.hotels.cityLabel": "City (KSA Focus)",
    "admin.hotels.city.riyadh": "Riyadh",
    "admin.hotels.city.jeddah": "Jeddah",
    "admin.hotels.city.alula": "AlUla",
    "admin.hotels.city.makkah": "Makkah",
    "admin.hotels.city.madinah": "Madinah",
    "admin.hotels.districtLabel": "District / Area",
    "admin.hotels.districtPlaceholder": "e.g. Al Hada Area",
    "admin.hotels.priceLabel": "Price per Night (SAR)",
    "admin.hotels.pricePlaceholder": "SAR 1500",
    "admin.hotels.ratingLabel": "Rating",
    "admin.hotels.latLabel": "Latitude",
    "admin.hotels.lngLabel": "Longitude",
    "admin.hotels.saveBtn": "Save Hotel Node",
    "admin.hotels.offline": "Offline",
    "admin.hotels.deleteTitle": "Decommission Node",
    "admin.hotels.deleteConfirm": "Are you sure you want to decommission this hotel node?",
    "admin.hotels.payloadCommitted": "Payload Committed",
    "admin.hotels.payloadCommittedMsg": "Master reservation configuration updated successfully.",
    "admin.hotels.payloadFailedMsg": "Could not write master configuration to Firestore.",
    "admin.hotels.hotelLogged": "Hotel Logged",
    "admin.hotels.hotelLoggedMsg": "Successfully integrated {name} into {city} sector.",
    "admin.hotels.hotelFailed": "Deployment Failed",
    "admin.hotels.hotelFailedMsg": "Could not register hotel node.",
    "admin.hotels.nodeDecommissioned": "Node Decommissioned",
    "admin.hotels.nodeDecommissionedMsg": "Hotel record purged from database.",
    "admin.hotels.purgeFailed": "Purge Failed",
    "admin.hotels.purgeFailedMsg": "Could not delete hotel document.",
    "admin.hotels.operationFailed": "Operation Failed",
    "admin.hr.tasksTitle": "Unassigned & Active Workloads",
    "admin.hr.colTypeId": "Type / ID",
    "admin.hr.colClient": "Client / Contact",
    "admin.hr.colStaff": "Assigned Staff",
    "admin.hr.colStatus": "Status",
    "admin.hr.colAction": "Command Action",
    "admin.hr.loadingTasks": "Loading operational queue...",
    "admin.hr.tasksEmpty": "No pending tasks in command queue.",
    "admin.hr.tasksError": "Failed to load dispatch telemetry.",
    "admin.hr.auditTitle": "Staff Telemetry & Action Ledger",
    "admin.hr.colActor": "Actor",
    "admin.hr.colActionCol": "Action",
    "admin.hr.colTarget": "Target Resource",
    "admin.hr.colTimestamp": "Timestamp",
    "admin.hr.loadingAudit": "Loading telemetry logs...",
    "admin.hr.auditEmpty": "No audit logs recorded.",
    "admin.hr.atsTitle": "Incoming Freelancer & Staff Applications",
    "admin.hr.colApplicant": "Applicant Name",
    "admin.hr.colEmail": "Email",
    "admin.hr.colCategory": "Category",
    "admin.hr.colActions": "Actions",
    "admin.hr.loadingCandidates": "Loading candidate pipeline...",
    "admin.hr.candidatesEmpty": "No candidate applications pending.",
    "admin.hr.typeSupport": "Support Ticket",
    "admin.hr.typeReservation": "Reservation",
    "admin.hr.unassigned": "-- Unassigned --",
    "admin.hr.noSummary": "No summary provided",
    "admin.hr.claimTitle": "Claim Ownership (Assign to Me)",
    "admin.hr.cycleTitle": "Cycle Task Status",
    "admin.hr.taskReassigned": "Task Reassigned",
    "admin.hr.taskReassignedMsg": "Dispatched to {email}",
    "admin.hr.ownershipLocked": "Ownership Locked",
    "admin.hr.ownershipLockedMsg": "Task successfully claimed.",
    "admin.hr.statusUpdated": "Status Updated",
    "admin.hr.statusUpdatedMsg": "Task state changed to {status}",
    "admin.hr.updateFailed": "Update Failed",
    "admin.hr.updateFailedMsg": "Firestore write rejected.",
    "admin.hr.applicant": "Applicant",
    "admin.hr.na": "N/A",
    "admin.hr.generalFreelancer": "General Freelancer",
    "admin.hr.approveCandidate": "Approve Candidate",
    "admin.hr.recent": "Recent",
    "admin.hr.system": "System",
    "admin.invoice.title": "Invoice Generator",
    "admin.invoice.breadcrumb.financials": "Financials",
    "admin.invoice.breadcrumb.current": "New Invoice",
    "admin.invoice.exportPdf": "Export PDF",
    "admin.invoice.issueBtn": "Issue Invoice",
    "admin.invoice.labels.clientEmail": "Client Email",
    "admin.invoice.labels.issueDate": "Issue Date",
    "admin.invoice.labels.dueDate": "Due Date",
    "admin.invoice.labels.taxRate": "Tax Rate (%)",
    "admin.invoice.labels.discount": "Discount (SAR)",
    "admin.invoice.labels.invoiceNo": "Invoice No:",
    "admin.invoice.labels.billTo": "Bill To:",
    "admin.invoice.placeholders.clientName": "e.g. Acme Corp",
    "admin.invoice.placeholders.clientEmail": "billing@acmecorp.com",
    "admin.invoice.sections.lineItems": "Line Items",
    "admin.invoice.sections.settings": "Settings",
    "admin.invoice.addItem": "+ Add Line Item",
    "admin.invoice.paper.companyName": "Danah Abdullah Al-Dera Trading Est.",
    "admin.invoice.paper.companyAddress": "Al-Jouf – Dumat Al-Jandal, Saudi Arabia",
    "admin.invoice.paper.title": "INVOICE",
    "admin.invoice.paper.footer": "Thank you for choosing Danah Travel & Tourism. Please remit payment by the due date.",
    "admin.invoice.col.description": "Description",
    "admin.invoice.col.qty": "Qty",
    "admin.invoice.col.unitPrice": "Unit Price",
    "admin.invoice.col.amount": "Amount",
    "admin.invoice.totals.subtotal": "Subtotal:",
    "admin.invoice.totals.discount": "Discount:",
    "admin.invoice.totals.tax": "Tax",
    "admin.invoice.totals.totalDue": "Total Due:",
    "admin.invoice.builder.description": "Description",
    "admin.invoice.builder.qty": "Qty",
    "admin.invoice.builder.price": "Price (SAR)",
    "admin.invoice.builder.descPlaceholder": "Flight ticket...",
    "admin.invoice.preview.clientName": "Client Name",
    "admin.invoice.preview.clientEmail": "client@email.com",
    "admin.invoice.processing": "Processing...",
    "admin.invoice.savedTitle": "Invoice Generated",
    "admin.invoice.savedMsg": "Invoice #{id} successfully saved.",
    "admin.invoice.saveFailedTitle": "Save Failed",
    "admin.invoice.saveFailedMsg": "Error saving invoice to database.",
    "admin.invoice.dbOffline": "System error: Database bridge offline.",
    "admin.invoice.alertSuccess": "SUCCESS: Invoice {id} Generated & Saved.",
    "admin.invoice.alertError": "Error saving invoice. Check console log.",
    "admin.packagesCenter.empty": "No packages found or permission denied on collections. Check console.",
    "admin.packagesCenter.editFormTitle": "Edit Package",
    "admin.packagesCenter.confirmDelete": "Delete this package?",
    "admin.packagesCenter.source_inventory": "Inventory",
    "admin.packagesCenter.source_products": "Product Room",
    "admin.reservations.total": "Total",
    "admin.reservations.newCount": "New",
    "admin.reservations.modalTitle": "Request Details",
    "admin.reservations.close": "Close",
    "admin.reservations.markProcessed": "Mark Processed",
    "admin.reservations.empty": "No reservations found.",
    "admin.reservations.error": "Failed to load data.",
    "admin.reservations.viewDetails": "View Full Details",
    "admin.reservations.markContacted": "Mark Contacted",
    "admin.reservations.processing": "Processing...",
    "admin.reservations.field.fullName": "Full Name",
    "admin.reservations.field.name": "Name",
    "admin.reservations.field.clientName": "Client Name",
    "admin.reservations.field.phone": "Phone",
    "admin.reservations.field.email": "Email",
    "admin.reservations.field.destination": "Destination",
    "admin.reservations.field.travelDate": "Travel Date",
    "admin.reservations.field.packageType": "Package Type",
    "admin.reservations.field.budget": "Budget",
    "admin.reservations.field.travellers": "Travellers",
    "admin.reservations.field.notes": "Notes",
    "admin.reservations.field.urgency": "Urgency",
    "admin.reservations.field.loc": "Location",
    "admin.reservations.field.doc": "Document",
    "admin.rewards.adjustBtn": "Adjust User Points",
    "admin.rewards.breadcrumb.loyalty": "Loyalty",
    "admin.rewards.breadcrumb.current": "Rewards Management",
    "admin.rewards.kpiTotalPoints": "Total Points Circulating",
    "admin.rewards.kpiTotalPointsSub": "Across all registered users",
    "admin.rewards.kpiTotalTx": "Total Transactions",
    "admin.rewards.kpiTotalTxSub": "Reward audit entries",
    "admin.rewards.kpiActiveEarners": "Active Earners",
    "admin.rewards.kpiActiveEarnersSub": "Users with balance > 0",
    "admin.rewards.userBalances": "User Balances",
    "admin.rewards.colUserName": "User Name",
    "admin.rewards.colEmail": "Email",
    "admin.rewards.colPoints": "Points",
    "admin.rewards.colStatus": "Status",
    "admin.rewards.loadingUsers": "Loading users...",
    "admin.rewards.txLog": "Reward Transactions Log",
    "admin.rewards.colUidSource": "UID / Source",
    "admin.rewards.colType": "Type",
    "admin.rewards.colTimestamp": "Timestamp",
    "admin.rewards.loadingTx": "Loading transactions...",
    "admin.rewards.modalTitle": "Manual Points Adjustment",
    "admin.rewards.selectUser": "Select User",
    "admin.rewards.chooseUser": "-- Choose User --",
    "admin.rewards.actionType": "Action Type",
    "admin.rewards.earnOption": "EARN (Add Points)",
    "admin.rewards.redeemOption": "REDEEM (Deduct Points)",
    "admin.rewards.pointsAmount": "Points Amount",
    "admin.rewards.pointsPlaceholder": "e.g. 100",
    "admin.rewards.sourceReason": "Source / Reason",
    "admin.rewards.sourcePlaceholder": "e.g. Admin Bonus",
    "admin.rewards.cancel": "Cancel",
    "admin.rewards.execute": "Execute Adjustment",
    "admin.rewards.dbError": "Database Error",
    "admin.rewards.dbErrorMsg": "Failed to fetch rewards telemetry.",
    "admin.rewards.processing": "Processing",
    "admin.rewards.processingMsg": "Executing secure point transaction...",
    "admin.rewards.updated": "Points Updated",
    "admin.rewards.updatedMsg": "Successfully adjusted user points and logged transaction.",
    "admin.rewards.failed": "Operation Failed",
    "admin.rewards.userNotFound": "User does not exist!",
    "admin.rewards.na": "N/A",
    "admin.rewards.ptsUnit": "pts",
    "admin.rewards.srcLabel": "Src:",
    "admin.rewards.manual": "manual",
    "admin.rewards.recent": "Recent",
    "admin.rewards.system": "System",
    "admin.rewards.earn": "EARN",
    "admin.rewards.redeem": "REDEEM",
    "admin.rewards.emptyUsers": "No users found.",
    "admin.rewards.emptyTx": "No reward transactions recorded.",
    "admin.products.phTitle": "Premium All-Inclusive",
    "admin.products.phTagline": "Tourism Package",
    "admin.products.phDestination": "Dubai, UAE",
    "admin.products.phDuration": "5 Days / 4 Nights",
    "admin.products.phAirline": "Saudia Airlines (SV 782)",
    "admin.products.phDate": "August 15, 2026",
    "admin.products.phFeatures": "5-Star Luxury Resort, Fine Dining, Safari",
    "admin.products.empty": "No products found in the product room.",
    "admin.products.editFormTitle": "Edit Product",
    "admin.products.retrieveFailed": "Error",
    "admin.products.retrieveFailedMsg": "Could not retrieve product record.",
    "admin.products.confirmDelete": "Are you sure you want to delete this product?",
    "admin.products.deletedTitle": "Product Deleted",
    "admin.products.deletedMsg": "Record purged from Firestore.",
    "admin.products.deleteFailed": "Deletion Failed",
    "admin.products.deleteFailedMsg": "Could not delete product.",
    "admin.products.updatedTitle": "Product Updated",
    "admin.products.updatedMsg": "Successfully modified product configuration.",
    "admin.products.createdTitle": "Product Created",
    "admin.products.createdMsg": "New product added to catalog successfully.",
    "admin.products.saveFailedMsg": "Could not save product data to Firestore.",
    "admin.inventory.searchPlaceholder": "Search inventory...",
    "admin.inventory.loading": "Loading...",
    "admin.inventory.empty": "No inventory items found.",
    "admin.inventory.noMatch": "No inventory items match your search.",
    "admin.inventory.loadError": "Failed to load.",
    "admin.inventory.editFormTitle": "Edit Inventory Item",
    "admin.inventory.saveFailed": "Save Failed",
    "admin.inventory.saveFailedMsg": "Could not save inventory item.",
    "admin.payments.openInvoice": "Open payment invoice",
    "admin.kpi.awaitingCount": "{count} awaiting issuance",
    "admin.kpi.requireAction": "{count} require action",
    "admin.kpi.totalInQueue": "Total in queue",
    "admin.kpi.totalClients": "+{count} total",
    "admin.kpi.registeredUsers": "Registered users",
    "admin.bookings.empty": "No bookings found.",
    "admin.bookings.loading": "Securely fetching dispatch queue...",
    "admin.bookings.error": "Database link severed. Retrying...",
    "admin.bookings.visaService": "Visa Service",
    "admin.bookings.passportService": "Passport Service",
    "admin.bookings.approvedTitle": "Approved",
    "admin.bookings.approvedMsg": "Record status updated successfully.",
    "admin.bookings.approveError": "Could not approve this record.",
    "admin.bookings.confirmDelete": "Delete this record permanently?",
    "admin.bookings.deletedTitle": "Deleted",
    "admin.bookings.deletedMsg": "Record removed from Firestore.",
    "admin.bookings.deleteError": "Could not delete this record.",
    "admin.bookings.detailsError": "Could not load booking details.",
    "admin.activity.empty": "No recent activity.",
    "admin.activity.systemAdmin": "System Admin",
    "admin.activity.on": "on",
    "admin.pipeline.new": "Applications Submitted",
    "admin.pipeline.review": "Document Review",
    "admin.pipeline.embassy": "Embassy Submission",
    "admin.pipeline.approved": "Approved (This Month)",
    "admin.pipeline.rejected": "Rejected / Resubmit",
    "admin.pipeline.activeCount": "{count} Active",
    "admin.pipeline.requestsCount": "{count} requests",
    "admin.agents.unnamed": "Unnamed",
    "admin.agents.roleLabel": "Agent",
    "admin.agents.bookingsCount": "{count} bookings",
    "admin.chart.revenueLabel": "Revenue (SAR)",
    "admin.chart.rangeSummary": "Last {days} days · SAR {total} total",
    "admin.export.compilingTitle": "Compiling Intel",
    "admin.export.compilingMsg": "Extracting live operational telemetry for CSV export...",
    "admin.export.completeTitle": "Export Complete",
    "admin.export.completeMsg": "Operational CSV intelligence report downloaded successfully.",
    "admin.export.failedTitle": "Export Failed",
    "admin.export.failedMsg": "Could not compile CSV records from Firestore.",
    "admin.export.printTitle": "Preparing Print Terminal",
    "admin.export.printMsg": "Optimizing command center layout for PDF extraction...",
    "admin.manual.promptRoute": "Enter Route / Destination (e.g., RUH → JED or Cairo Tour):",
    "admin.manual.promptAmount": "Enter Total Amount (SAR):",
    "admin.manual.promptEmail": "Enter Client Email:",
    "admin.manual.executingTitle": "Executing",
    "admin.manual.executingMsg": "Writing manual booking record to Firestore...",
    "admin.manual.clientFallback": "Manual Booking Client",
    "admin.manual.securedTitle": "Booking Secured",
    "admin.manual.securedMsg": "Manual itinerary registered in command database.",
    "admin.manual.failedMsg": "Could not commit manual booking.",
    "admin.visa.promptApplicant": "Enter Applicant Full Name:",
    "admin.visa.promptPassport": "Enter Passport Number:",
    "admin.visa.processingTitle": "Processing Visa",
    "admin.visa.processingMsg": "Submitting visa queue entry...",
    "admin.visa.defaultDestination": "Saudi Arabia Visa",
    "admin.visa.queuedTitle": "Visa Queued",
    "admin.visa.queuedMsg": "Application routed to Document Review stage.",
    "admin.visa.queueFailedTitle": "Queue Failed",
    "admin.visa.queueFailedMsg": "Could not register visa application.",
    "admin.clients.promptName": "Enter Client Full Name:",
    "admin.clients.promptEmail": "Enter Client Email:",
    "admin.clients.registeringTitle": "Registering",
    "admin.clients.registeringMsg": "Creating client record in directory...",
    "admin.clients.addedTitle": "Client Added",
    "admin.clients.addedMsg": "New profile established in access directory.",
    "admin.clients.failedTitle": "Registration Failed",
    "admin.clients.failedMsg": "Could not create user record.",
    "admin.flights.promptOrigin": "Enter Origin Airport Code (e.g., RUH):",
    "admin.flights.promptDestination": "Enter Destination Airport Code (e.g., JED):",
    "admin.flights.promptDate": "Enter Departure Date (YYYY-MM-DD):",
    "admin.flights.pingTitle": "GDS Ping",
    "admin.flights.pingMsg": "Querying Amadeus live flight stream...",
    "admin.flights.connectedTitle": "GDS Connected",
    "admin.flights.connectedMsg": "Found {count} active live flights for {origin} → {destination}.",
    "admin.flights.noResultsTitle": "No Results",
    "admin.flights.noResultsMsg": "GDS returned zero matching flights for parameters.",
    "admin.flights.errorTitle": "GDS Error",
    "admin.flights.errorMsg": "Failed to communicate with Amadeus gateway endpoint.",
  ar: {
    "preloader.label": "جارٍ التحميل…",
    "admin.sidebar.commandCenter": "مركز القيادة",
    "admin.sidebar.invoice": "مولّد الفواتير",
    "admin.sidebar.packages": "الباقات",
    "admin.sidebar.hotelOps": "عمليات الفنادق والشحن",
    "admin.sidebar.payments": "سجل المدفوعات",
    "admin.sidebar.hr": "الموارد البشرية والعمليات",
    "admin.sidebar.accessControl": "التحكم بالوصول",
    "admin.sidebar.rewards": "المكافآت والنقاط",
    "admin.sidebar.inventoryLabel": "إدارة المخزون",
    "admin.sidebar.ops": "العمليات",
    "admin.sidebar.dashboard": "لوحة القيادة",
    "admin.sidebar.inventory": "المخزون",
    "admin.sidebar.products": "المنتجات",
    "admin.sidebar.reservations": "الحجوزات",
    "admin.sidebar.packagesCenter": "مركز الباقات",
    "admin.sidebar.analytics": "التحليلات",
    "admin.sidebar.revenueReports": "تقارير الإيرادات",
    "admin.sidebar.performance": "الأداء",
    "admin.sidebar.system": "النظام",
    "admin.sidebar.finance": "المالية والمدفوعات",
    "admin.sidebar.agentRoles": "أدوار الوكلاء",
    "admin.sidebar.settings": "إعدادات المنصة",
    "admin.sidebar.publicSite": "عرض الموقع العام",
    "admin.sidebar.aria": "تنقل الإدارة",
    "admin.sidebar.toggle": "طي أو توسيع القائمة الجانبية",
    "admin.sidebar.openMenu": "فتح قائمة التنقل",
    "admin.sidebar.collapse": "طي القائمة الجانبية",
    "admin.sidebar.expand": "توسيع القائمة الجانبية",
    "admin.sidebar.commandCenter": "مركز القيادة",
    "admin.sidebar.invoice": "مولّد الفواتير",
    "admin.sidebar.packages": "الباقات",
    "admin.sidebar.hotelOps": "عمليات الفنادق والشحن",
    "admin.sidebar.payments": "سجل المدفوعات",
    "admin.sidebar.hr": "الموارد البشرية والعمليات",
    "admin.sidebar.accessControl": "التحكم بالوصول",
    "admin.sidebar.rewards": "المكافآت والنقاط",
    "admin.sidebar.inventoryLabel": "إدارة المخزون",
    "admin.breadcrumb.home": "دانة",
    "admin.breadcrumb.admin": "المشرف",
    "admin.breadcrumb.cmd": "مركز القيادة",
    "admin.cmdTitle": "مركز القيادة",
    "admin.cmd.placeholder": "ابحث عن حجوزات، عملاء، PNR، تأشيرات…",
    "admin.cmd.trigger": "فتح لوحة الأوامر",
    "admin.cmd.empty": "لا توجد صفحات أو إجراءات مطابقة.",
    "admin.cmd.pages": "الصفحات والإجراءات",
    "admin.liveSnapshot": "لقطة تشغيلية مباشرة — <span id=\"live-date\">…</span>",
    "admin.exportReport": "تصدير التقرير",
    "admin.manualBooking": "حجز يدوي",
    "admin.kpi.vsYesterday": "مقارنة بالأمس",
    "admin.kpi.awaitingIssuance": "بانتظار الإصدار",
    "admin.kpi.revenue": "إيرادات اليوم",
    "admin.kpi.pending": "حجوزات معلقة",
    "admin.kpi.visa": "طابور التأشيرات",
    "admin.kpi.clients": "العملاء النشطون",
    "admin.chart.revenueTitle": "اتجاه الإيرادات",
    "admin.chart.revenueSub": "آخر 14 يوم",
    "admin.chart.7d": "7 أيام",
    "admin.chart.14d": "14 يوم",
    "admin.chart.30d": "30 يوم",
    "admin.chart.typesTitle": "الحجوزات حسب النوع",
    "admin.chart.typesSub": "الشهر الحالي",
    "admin.chart.flights": "الرحلات",
    "admin.chart.visa": "خدمات التأشيرة",
    "admin.chart.hotel": "حجوزات الفنادق",
    "admin.chart.tours": "الباقات السياحية",
    "admin.chart.corp": "الشركات",
    "admin.table.id": "رقم الحجز",
    "admin.table.client": "العميل",
    "admin.table.service": "المسار / الخدمة",
    "admin.table.amount": "المبلغ",
    "admin.table.agent": "الوكيل",
    "admin.table.status": "الحالة",
    "admin.table.date": "التاريخ",
    "admin.table.showing": "عرض 1–5 من 34 حجزاً",
    "admin.tab.all": "الكل",
    "admin.tab.pending": "معلق",
    "admin.tab.urgent": "عاجل",
    "admin.tab.complete": "مكتمل",
    "admin.filter.all": "جميع الأنواع",
    "admin.filter.flight": "رحلة",
    "admin.filter.visa": "تأشيرة",
    "admin.filter.hotel": "فندق",
    "admin.filter.package": "باقة",
    "admin.quick.title": "إجراءات سريعة",
    "admin.quick.newBooking": "حجز جديد",
    "admin.quick.processVisa":"معالجة التأشيرة",
    "admin.quick.addClient": "إضافة عميل",
    "admin.quick.exportPDF": "تصدير PDF",
    "admin.quick.checkFlights":"فحص الرحلات",
    "admin.quick.command": "الأوامر ⌘K",
    "admin.activity.title": "النشاط الحي",
    "admin.visa.title": "خط أنابيب التأشيرات",
    "admin.visa.subtitle": "مراحل المعالجة الحالية",
    "admin.agents.title": "أداء الوكلاء",
    "admin.agents.subtitle": "يونيو 2026 · مرتبة حسب الإيرادات",
    "admin.agents.month": "شهر",
    "admin.agents.quarter": "ربع سنة",
    "admin.agents.year": "سنة",
    "admin.signOut": "تسجيل خروج",
    "admin.cmd.quickActions": "إجراءات سريعة",
    "admin.cmd.newBooking":   "حجز يدوي جديد",
    "admin.cmd.visa":         "معالجة طلب التأشيرة",
    "admin.cmd.addClient":    "تسجيل عميل جديد",
    "admin.cmd.export":       "تصدير التقرير",
    "admin.cmd.support":      "فتح تذكرة دعم",
    "admin.cmd.recent":       "الحجوزات الأخيرة",
    "admin.cmd.navigate":     "تنقل",
    "admin.cmd.open":         "افتح",
    "admin.cmd.close":        "إغلاق",
    "admin.notif.title":      "الإشعارات",
    "admin.notif.markRead":   "تحديد الكل كمقروء",
    "admin.notif.viewAll":    "عرض جميع الإشعارات →",
    "admin.notif.bookings":   "طلبات حجز جديدة بانتظار المراجعة",
    "admin.notif.support":    "تذاكر دعم تحتاج إلى رد",
    "admin.notif.payments":   "نشاط سجل المدفوعات",
    "admin.notif.markedRead": "تم تحديد جميع الإشعارات كمقروءة.",
    "admin.theme.toggle":     "تبديل السمة",
    "admin.action.view":      "عرض",
    "admin.action.approve":   "اعتماد",
    "admin.action.delete":    "حذف",
    "admin.bookingDetails.title":  "تفاصيل الحجز",
    "admin.bookingDetails.email":  "البريد الإلكتروني",
    "admin.bookingDetails.source": "المصدر",
    "admin.inventory.title": "إدارة المخزون",
    "admin.inventory.addBtn": "إضافة عنصر جديد",
    "admin.inventory.formTitle": "إضافة عنصر للمخزون",
    "admin.inventory.type": "النوع",
    "admin.inventory.flight": "رحلة",
    "admin.inventory.package": "باقة",
    "admin.inventory.status": "الحالة",
    "admin.inventory.active": "نشط",
    "admin.inventory.inactive": "غير نشط",
    "admin.inventory.airline": "شركة الطيران",
    "admin.inventory.flightNumber": "رقم الرحلة",
    "admin.inventory.origin": "المغادرة",
    "admin.inventory.destination": "الوجهة",
    "admin.inventory.departure": "وقت المغادرة (ISO)",
    "admin.inventory.arrival": "وقت الوصول (ISO)",
    "admin.inventory.baseFare": "السعر الأساسي (ريال)",
    "admin.inventory.tax": "الضريبة (ريال)",
    "admin.inventory.total": "الإجمالي (ريال)",
    "admin.inventory.logo": "رابط شعار شركة الطيران",
    "admin.inventory.cancel": "إلغاء",
    "admin.inventory.save": "حفظ",
    "admin.inventory.id": "المعرف",
    "admin.inventory.route": "المسار",
    "admin.inventory.fare": "السعر",
    "admin.inventory.actions": "إجراءات",
    "admin.packagesCenter.searchPlaceholder": "ابحث بالعنوان، شركة الطيران، أو المسار...",
    "admin.packagesCenter.title": "مركز الباقات",
    "admin.packagesCenter.sourceAll": "جميع المصادر",
    "admin.packagesCenter.sourceInventory": "المخزون",
    "admin.packagesCenter.sourceProducts": "غرفة المنتجات",
    "admin.packagesCenter.addBtn": "إضافة باقة",
    "admin.packagesCenter.formTitle": "إضافة باقة",
    "admin.packagesCenter.titleRoute": "العنوان / المسار",
    "admin.packagesCenter.titleRoutePlaceholder": "مثال: الرياض → دبي أو شامل كلياً",
    "admin.packagesCenter.airline": "شركة الطيران / الناقل",
    "admin.packagesCenter.airlinePlaceholder": "الإمارات / السعودية",
    "admin.packagesCenter.flight": "رقم الرحلة",
    "admin.packagesCenter.flightPlaceholder": "EK800",
    "admin.packagesCenter.origin": "المحطة الأولى",
    "admin.packagesCenter.originPlaceholder": "RUH",
    "admin.packagesCenter.destination": "الوجهة",
    "admin.packagesCenter.destinationPlaceholder": "DXB",
    "admin.packagesCenter.baseFare": "السعر الأساسي (ريال)",
    "admin.packagesCenter.baseFarePlaceholder": "٣٧٥٠٫٠٠",
    "admin.packagesCenter.tax": "الضريبة (ريال)",
    "admin.packagesCenter.taxPlaceholder": "١٤٢٫٠٠",
    "admin.packagesCenter.total": "الإجمالي (ريال)",
    "admin.packagesCenter.totalPlaceholder": "٤٣١٢٫٥٠",
    "admin.packagesCenter.image": "رابط الصورة",
    "admin.packagesCenter.imagePlaceholder": "/media/airlines/ek.png",
    "admin.packagesCenter.features": "المميزات / الوصف",
    "admin.packagesCenter.featuresPlaceholder": "منتجع 5 نجوم، سفاري، إلخ.",
    "admin.packagesCenter.cancel": "إلغاء",
    "admin.packagesCenter.save": "حفظ",
    "admin.packagesCenter.source": "المصدر",
    "admin.packagesCenter.actions": "الإجراءات",
    "admin.packagesCenter.loading": "جارٍ التحميل...",
    "admin.sidebar.credentials": "أوراق الاعتماد",
    "admin.credentials.title": "مدير أوراق الاعتماد",
    "admin.credentials.addBtn": "إضافة وثيقة",
    "admin.credentials.formTitle": "إضافة وثيقة",
    "admin.credentials.name": "اسم الوثيقة",
    "admin.credentials.file": "رفع الملف",
    "admin.credentials.cancel": "إلغاء",
    "admin.credentials.save": "حفظ",
    "admin.credentials.type": "النوع",
    "admin.credentials.preview": "معاينة",
    "admin.credentials.actions": "إجراءات",
    "admin.kpi.todayRevenue": "إيرادات اليوم",
    "admin.dept.command": "القيادة والتحليلات",
    "admin.dept.bookings": "الحجوزات والتنفيذ",
    "admin.dept.catalog": "الكتالوج والتسعير",
    "admin.dept.finance": "المالية والسجل",
    "admin.dept.b2b": "الأعمال والدعم",
    "admin.dept.system": "النظام والتدقيق",
    "admin.nav.soon": "قريباً",
    "admin.sidebar.visaVault": "خزنة التأشيرات",
    "admin.sidebar.umrahGroups": "العمرة والزيارة",
    "admin.sidebar.suppliers": "الموردون وشركات الإدارة",
    "admin.sidebar.supportTickets": "تذاكر الدعم",
    "admin.sidebar.analyticsReports": "التحليلات والتقارير",
    "admin.sidebar.liveOps": "مراقبة العمليات",
    "admin.sidebar.refunds": "المبالغ المستردة",
    "admin.sidebar.reconciliation": "المطابقة المالية",
    "admin.sidebar.corporate": "حسابات الشركات",
    "admin.sidebar.agents": "وكلاء السفر",
    "admin.sidebar.auditTrail": "سجل التدقيق",
    "admin.visa.title": "خزنة التأشيرات والمستندات",
    "admin.visa.subtitle": "طلبات الجوازات والهويات والتأشيرات مع متابعة تواريخ الانتهاء.",
    "admin.visa.traveler": "المسافر",
    "admin.visa.passport": "الجواز / الهوية",
    "admin.visa.nationality": "الجنسية",
    "admin.visa.visaType": "نوع التأشيرة",
    "admin.visa.expiry": "تاريخ الانتهاء",
    "admin.visa.status": "الحالة",
    "admin.visa.actions": "إجراءات",
    "admin.visa.approve": "اعتماد",
    "admin.visa.reject": "رفض",
    "admin.visa.valid": "سارية",
    "admin.visa.expiring": "تنتهي قريباً",
    "admin.visa.expired": "منتهية",
    "admin.visa.pending": "قيد المراجعة",
    "admin.visa.approved": "معتمدة",
    "admin.visa.rejected": "مرفوضة",
    "admin.visa.total": "إجمالي المستندات",
    "admin.visa.awaitingReview": "بانتظار المراجعة",
    "admin.visa.expiringSoon": "تنتهي خلال ٣٠ يوماً",
    "admin.visa.loading": "جارٍ تحميل مستندات التأشيرات…",
    "admin.visa.empty": "لا توجد طلبات تأشيرات أو مستندات.",
    "admin.support.title": "تذاكر الدعم",
    "admin.support.subtitle": "محادثات العملاء والوكلاء مرتبة حسب الأولوية.",
    "admin.support.subject": "الموضوع",
    "admin.support.requester": "مقدم الطلب",
    "admin.support.priority": "الأولوية",
    "admin.support.status": "الحالة",
    "admin.support.updated": "آخر تحديث",
    "admin.support.reply": "رد",
    "admin.support.replyTitle": "الرد على التذكرة",
    "admin.support.message": "الرسالة",
    "admin.support.send": "إرسال الرد",
    "admin.support.cancel": "إلغاء",
    "admin.support.loading": "جارٍ تحميل التذاكر…",
    "admin.support.empty": "لا توجد تذاكر دعم.",
    "admin.support.open": "مفتوحة",
    "admin.support.pending": "معلّقة",
    "admin.support.resolved": "محلولة",
    "admin.support.low": "منخفضة",
    "admin.support.normal": "عادية",
    "admin.support.high": "عالية",
    "admin.support.urgent": "عاجلة",
    "admin.support.openCount": "تذاكر مفتوحة",
    "admin.support.urgentCount": "عاجلة",
    "admin.support.resolvedCount": "محلولة",
    "admin.suppliers.title": "الموردون وشركات الإدارة",
    "admin.suppliers.subtitle": "شركات الطيران والفنادق وشركات إدارة الوجهات حسب مرحلة الحجز.",
    "admin.suppliers.name": "المورد",
    "admin.suppliers.type": "النوع",
    "admin.suppliers.stage": "المرحلة",
    "admin.suppliers.contact": "التواصل",
    "admin.suppliers.amount": "المبلغ (ريال)",
    "admin.suppliers.updated": "آخر تحديث",
    "admin.suppliers.loading": "جارٍ تحميل سلسلة الموردين…",
    "admin.suppliers.empty": "لا يوجد موردون مسجلون.",
    "admin.suppliers.requested": "مطلوب",
    "admin.suppliers.quoted": "تم التسعير",
    "admin.suppliers.optioned": "خيار مبدئي",
    "admin.suppliers.confirmed": "مؤكد",
    "admin.suppliers.paid": "مدفوع",
    "admin.suppliers.airline": "شركة طيران",
    "admin.suppliers.hotel": "فندق",
    "admin.suppliers.dmc": "شركة إدارة وجهات",
    "admin.umrah.title": "مجموعات العمرة والزيارة",
    "admin.umrah.subtitle": "رحلات المجموعات داخل المملكة وتصاريح نسك وتخصيص الفنادق وبيانات النقل.",
    "admin.umrah.group": "المجموعة / الرحلة",
    "admin.umrah.departure": "المغادرة",
    "admin.umrah.return": "العودة",
    "admin.umrah.pilgrims": "المعتمرون",
    "admin.umrah.nusuk": "تصاريح نسك",
    "admin.umrah.makkahHotel": "فندق مكة",
    "admin.umrah.madinahHotel": "فندق المدينة",
    "admin.umrah.transport": "النقل",
    "admin.umrah.manifest": "كشف النقل",
    "admin.umrah.loading": "جارٍ تحميل مجموعات العمرة…",
    "admin.umrah.empty": "لا توجد رحلات عمرة.",
    "admin.umrah.groups": "مجموعات نشطة",
    "admin.umrah.pilgrimTotal": "المعتمرون المحجوزون",
    "admin.umrah.permitsIssued": "التصاريح الصادرة",
    "admin.umrah.pendingPermits": "تصاريح معلّقة",
    "admin.umrah.manifestTitle": "كشف النقل",
    "admin.umrah.close": "إغلاق",
    "admin.visa.refresh": "تحديث",
    "admin.visa.all": "الكل",
    "admin.visa.subtitleShort": "جوازات وهويات وتأشيرات محفوظة",
    "admin.visa.awaitingReviewSub": "مقدّمة ولم يتم اتخاذ إجراء بشأنها",
    "admin.visa.expiringSoonSub": "تشمل المستندات المنتهية فعلاً",
    "admin.support.refresh": "تحديث",
    "admin.support.all": "الكل",
    "admin.support.allPriorities": "كل الأولويات",
    "admin.support.actions": "إجراءات",
    "admin.suppliers.refresh": "تحديث",
    "admin.suppliers.pipeline": "سلسلة الموردين",
    "admin.suppliers.allTypes": "كل الأنواع",
    "admin.umrah.refresh": "تحديث",
    "admin.umrah.addGroup": "إضافة رحلة",
    "admin.umrah.departures": "الرحلات",
    "admin.umrah.cancel": "إلغاء",
    "admin.umrah.save": "حفظ الرحلة",
    "footer.desc": "شريك سفرك الموثوق في وسط الرياض منذ 2016 — نصل المملكة العربية السعودية بالعالم من خلال خدمة استثنائية وقيمة لا تُضاهى.",
    "footer.services": "الخدمات",
    "footer.booking": "حجز رحلة",
    "footer.visa": "خدمات التأشيرة",
    "footer.tours": "باقات سياحية",
    "footer.hotel": "حجز فندق",
    "footer.corp": "سفر الشركات",
    "footer.reservations": "الحجوزات",
    "footer.topDests": "أفضل الوجهات",
    "footer.newsletter": "ابق على اطلاع",
    "footer.newsletter_desc": "اشترك للحصول على عروض حصرية وعروض مبكرة وإلهام للسفر مباشرة إلى بريدك الوارد.",
    "footer.subscribe": "اشتراك",
    "footer.nospam": "لا بريد مزعج أبداً. يمكنك إلغاء الاشتراك في أي وقت.",
    "footer.sta": "مرخصة من STA",
    "footer.iata": "معتمدة من IATA",
    "footer.ssl": "مؤمنة بـ SSL",
    "footer.copy": "© 2026 مؤسسة دانه عبدالله الدرع للتجارة. جميع الحقوق محفوظة. | بسجل تجاري: 7053951054",
    "footer.privacy": "سياسة الخصوصية",
    "footer.terms": "شروط الخدمة",
    "footer.cookies": "سياسة الكوكيز",
    "footer.hq": "المقر الرئيسي: الرياض، المنطقة الوسطى",
    "footer.cr": "السجل التجاري: 7053951054",
    "admin.sidebar.pricingMarkup": "التسعير والهوامش",
    "admin.sidebar.refundsDisputes": "المبالغ المستردة والنزاعات",
    "admin.sidebar.marginLedger": "سجل الهوامش",
    "admin.sidebar.b2bAgents": "وكلاء الأعمال",
    "admin.pricing.title": "قواعد التسعير والهوامش",
    "admin.pricing.subtitle": "هامش ربح ديناميكي حسب قناة البيع (أفراد/شركات) وفئة السفر، مع أكواد الخصم.",
    "admin.pricing.refresh": "تحديث",
    "admin.pricing.activeRules": "قواعد الهامش النشطة",
    "admin.pricing.avgB2c": "متوسط هامش الأفراد",
    "admin.pricing.avgB2b": "متوسط هامش الشركات",
    "admin.pricing.activeCoupons": "أكواد الخصم النشطة",
    "admin.pricing.tabMarkup": "قواعد الهامش",
    "admin.pricing.tabCoupons": "العروض والكوبونات",
    "admin.pricing.channel": "القناة",
    "admin.pricing.b2c": "أفراد — تجزئة",
    "admin.pricing.b2b": "شركات — وكالات",
    "admin.pricing.category": "فئة السفر",
    "admin.pricing.catFlight": "طيران",
    "admin.pricing.catHotel": "فندق",
    "admin.pricing.catVisa": "تأشيرة",
    "admin.pricing.catPackage": "باقة",
    "admin.pricing.catUmrah": "العمرة والزيارة",
    "admin.pricing.catTransport": "نقل",
    "admin.pricing.markupValue": "نسبة الهامش %",
    "admin.pricing.note": "ملاحظة",
    "admin.pricing.addRule": "إضافة قاعدة",
    "admin.pricing.status": "الحالة",
    "admin.pricing.actions": "إجراءات",
    "admin.pricing.loadingRules": "جارٍ تحميل قواعد الهامش…",
    "admin.pricing.emptyRules": "لا توجد قواعد هامش بعد.",
    "admin.pricing.code": "الكود",
    "admin.pricing.discountType": "نوع الخصم",
    "admin.pricing.percent": "نسبة مئوية",
    "admin.pricing.fixed": "مبلغ ثابت (ريال)",
    "admin.pricing.value": "القيمة",
    "admin.pricing.expiry": "تاريخ الانتهاء",
    "admin.pricing.usageLimit": "حد الاستخدام",
    "admin.pricing.createCoupon": "إنشاء كوبون",
    "admin.pricing.discount": "الخصم",
    "admin.pricing.usage": "الاستخدام",
    "admin.pricing.loadingCoupons": "جارٍ تحميل الكوبونات…",
    "admin.pricing.emptyCoupons": "لا توجد أكواد خصم بعد.",
    "admin.refunds.title": "المبالغ المستردة والنزاعات",
    "admin.refunds.subtitle": "غرامات الإلغاء وإشعارات الدائن وقائمة الموافقة على الاسترداد.",
    "admin.refunds.refresh": "تحديث",
    "admin.refunds.kpiPending": "طلبات استرداد معلّقة",
    "admin.refunds.kpiRequested": "المبلغ المطلوب",
    "admin.refunds.kpiApproved": "تمت الموافقة",
    "admin.refunds.kpiDisputed": "قيد النزاع",
    "admin.refunds.calcTitle": "حاسبة غرامة الإلغاء",
    "admin.refunds.calcBadge": "شرائح متوافقة مع هيئة الزكاة والضريبة",
    "admin.refunds.bookingAmount": "مبلغ الحجز (ريال)",
    "admin.refunds.daysBefore": "الأيام قبل المغادرة",
    "admin.refunds.serviceType": "نوع الخدمة",
    "admin.refunds.calculate": "احسب",
    "admin.refunds.penaltyPct": "نسبة الغرامة",
    "admin.refunds.penaltyAmount": "الغرامة",
    "admin.refunds.vatOnPenalty": "ضريبة القيمة المضافة (15%)",
    "admin.refunds.refundable": "المبلغ المسترد للعميل",
    "admin.refunds.calcNote": "الشرائح: أكثر من 30 يوماً 10%، 14-29 يوماً 25%، 7-13 يوماً 50%، أقل من 7 أيام 100%. تُحتسب الضريبة على الغرامة لا على المبلغ المسترد.",
    "admin.refunds.all": "الكل",
    "admin.refunds.pending": "معلّق",
    "admin.refunds.approved": "معتمد",
    "admin.refunds.disputed": "نزاع",
    "admin.refunds.client": "العميل",
    "admin.refunds.booking": "الحجز",
    "admin.refunds.amount": "المبلغ",
    "admin.refunds.reason": "السبب",
    "admin.refunds.status": "الحالة",
    "admin.refunds.actions": "إجراءات",
    "admin.refunds.loading": "جارٍ تحميل قائمة الاسترداد…",
    "admin.refunds.empty": "لا توجد طلبات استرداد.",
    "admin.refunds.creditNote": "إصدار إشعار دائن",
    "admin.refunds.creditAmount": "مبلغ الإشعار (ريال)",
    "admin.refunds.creditNoteText": "ملاحظة",
    "admin.refunds.creditNotePlaceholder": "رصيد صالح 12 شهراً على الحجوزات المستقبلية.",
    "admin.refunds.cancel": "إلغاء",
    "admin.refunds.issue": "إصدار الإشعار",
    "admin.finance.title": "المالية وسجل الهوامش",
    "admin.finance.subtitle": "مطابقة مدفوعات العملاء الواردة مع مستحقات الموردين وضريبة القيمة المضافة 15%.",
    "admin.finance.periodAll": "كل الفترات",
    "admin.finance.period30": "آخر 30 يوماً",
    "admin.finance.period90": "آخر 90 يوماً",
    "admin.finance.period365": "آخر 12 شهراً",
    "admin.finance.refresh": "تحديث",
    "admin.finance.incoming": "مدفوعات العملاء المستلمة",
    "admin.finance.outgoing": "مستحقات الموردين",
    "admin.finance.margin": "هامش الربح الإجمالي",
    "admin.finance.vat": "التزام ضريبة القيمة المضافة (15%)",
    "admin.finance.vatNote": "تقديري على الهامش — يُعتمد مع إقرار هيئة الزكاة والضريبة",
    "admin.finance.ledger": "سجل المطابقة",
    "admin.finance.reference": "المرجع",
    "admin.finance.source": "التاريخ",
    "admin.finance.incomingCol": "وارد",
    "admin.finance.outgoingCol": "صادر",
    "admin.finance.marginCol": "الهامش",
    "admin.finance.vatCol": "ضريبة 15%",
    "admin.finance.netCol": "الصافي",
    "admin.finance.loading": "جارٍ بناء سجل المطابقة…",
    "admin.finance.empty": "لا توجد صفوف مطابقة لهذه الفترة.",
    "admin.finance.disclaimer": "الأرقام مستخرجة من مجموعتي payments و suppliers وهي إرشادية فقط. التحقق من جهة الخادم يبقى المرجع النهائي لأي إقرار نظامي.",
    "admin.b2b.title": "وكلاء وشركاء الأعمال",
    "admin.b2b.subtitle": "حسابات الوكلاء الفرعيين وشركاء السفر للشركات مع حدود الائتمان والمحافظ وفئات العمولة.",
    "admin.b2b.refresh": "تحديث",
    "admin.b2b.addAgent": "إضافة وكيل",
    "admin.b2b.kpiAgents": "الحسابات النشطة",
    "admin.b2b.kpiCredit": "إجمالي الائتمان الممنوح",
    "admin.b2b.kpiWallet": "أرصدة المحافظ",
    "admin.b2b.kpiCommission": "متوسط العمولة",
    "admin.b2b.newAgent": "حساب أعمال جديد",
    "admin.b2b.name": "اسم الحساب",
    "admin.b2b.type": "النوع",
    "admin.b2b.subAgent": "وكيل فرعي",
    "admin.b2b.corporate": "شركة",
    "admin.b2b.tier": "فئة العمولة",
    "admin.b2b.silver": "فضي — 3%",
    "admin.b2b.gold": "ذهبي — 5%",
    "admin.b2b.platinum": "بلاتيني — 7%",
    "admin.b2b.creditLimit": "حد الائتمان (ريال)",
    "admin.b2b.email": "البريد الإلكتروني",
    "admin.b2b.accounts": "حسابات الشركاء",
    "admin.b2b.allTypes": "جميع الأنواع",
    "admin.b2b.wallet": "رصيد المحفظة",
    "admin.b2b.status": "الحالة",
    "admin.b2b.actions": "إجراءات",
    "admin.b2b.loading": "جارٍ تحميل حسابات الشركاء…",
    "admin.b2b.empty": "لا توجد حسابات شركاء بعد.",
    "admin.b2b.topupTitle": "تعبئة المحفظة",
    "admin.b2b.topupAmount": "المبلغ (ريال)",
    "admin.b2b.topupConfirm": "إضافة للمحفظة",
    "admin.b2b.cancel": "إلغاء",
    "admin.sidebar.itineraryBuilder": "منشئ المسارات",
    "admin.sidebar.cmsContent": "محتوى الموقع",
    "admin.sidebar.integrationsAudit": "التكاملات والتدقيق",
    "admin.itinerary.title": "منشئ المسارات وعروض الأسعار",
    "admin.itinerary.subtitle": "مسارات مخصصة لكبار الشخصيات متعددة الرحلات مع التسعير والتحويل إلى طلب حجز.",
    "admin.itinerary.refresh": "تحديث",
    "admin.itinerary.newQuote": "عرض سعر جديد",
    "admin.itinerary.kpiTotal": "إجمالي العروض",
    "admin.itinerary.kpiDraft": "عروض مسودة",
    "admin.itinerary.kpiConverted": "تم تحويلها",
    "admin.itinerary.kpiValue": "قيمة العروض",
    "admin.itinerary.builder": "منشئ العرض",
    "admin.itinerary.builderBadge": "متعدد الرحلات · كبار الشخصيات / مخصص",
    "admin.itinerary.clientName": "اسم العميل",
    "admin.itinerary.clientEmail": "بريد العميل",
    "admin.itinerary.tier": "الفئة",
    "admin.itinerary.vip": "كبار الشخصيات",
    "admin.itinerary.bespoke": "مخصص",
    "admin.itinerary.corporate": "شركات",
    "admin.itinerary.pax": "عدد المسافرين",
    "admin.itinerary.markup": "نسبة الهامش %",
    "admin.itinerary.legs": "رحلات الطيران",
    "admin.itinerary.addLeg": "إضافة رحلة",
    "admin.itinerary.leg": "الرحلة",
    "admin.itinerary.from": "من",
    "admin.itinerary.to": "إلى",
    "admin.itinerary.carrier": "الناقل",
    "admin.itinerary.date": "التاريخ",
    "admin.itinerary.fare": "السعر (ريال)",
    "admin.itinerary.services": "الفنادق والخدمات",
    "admin.itinerary.subtotal": "المجموع الفرعي",
    "admin.itinerary.markupValue": "الهامش",
    "admin.itinerary.vat": "ضريبة 15%",
    "admin.itinerary.total": "الإجمالي",
    "admin.itinerary.reset": "إعادة تعيين",
    "admin.itinerary.saveQuote": "حفظ العرض",
    "admin.itinerary.saved": "العروض المحفوظة",
    "admin.itinerary.client": "العميل",
    "admin.itinerary.legsCol": "الرحلات",
    "admin.itinerary.status": "الحالة",
    "admin.itinerary.actions": "إجراءات",
    "admin.itinerary.loading": "جارٍ تحميل العروض…",
    "admin.itinerary.empty": "لا توجد عروض محفوظة بعد.",
    "admin.analytics.title": "التحليلات وتقارير الإدارة",
    "admin.analytics.subtitle": "تقارير تنفيذية عبر المدفوعات والحجوزات ووكلاء الأعمال.",
    "admin.analytics.export": "تصدير CSV",
    "admin.analytics.run": "تشغيل التقرير",
    "admin.analytics.filters": "معايير التقرير",
    "admin.analytics.from": "من تاريخ",
    "admin.analytics.to": "إلى تاريخ",
    "admin.analytics.vertical": "القطاع",
    "admin.analytics.allVerticals": "جميع القطاعات",
    "admin.analytics.allTime": "كل الفترات",
    "admin.analytics.kpiRevenue": "صافي الإيرادات",
    "admin.analytics.kpiBookings": "الحجوزات",
    "admin.analytics.kpiAgents": "مساهمو الأعمال",
    "admin.analytics.kpiAov": "متوسط قيمة الحجز",
    "admin.analytics.byVertical": "الإيرادات حسب القطاع",
    "admin.analytics.verticalCol": "القطاع",
    "admin.analytics.countCol": "الحجوزات",
    "admin.analytics.revenueCol": "الإيراد",
    "admin.analytics.shareCol": "النسبة",
    "admin.analytics.loading": "جارٍ بناء التقرير…",
    "admin.analytics.byAgent": "أفضل وكلاء الأعمال",
    "admin.analytics.agentCol": "الوكيل",
    "admin.analytics.tierCol": "الفئة",
    "admin.analytics.creditCol": "الائتمان",
    "admin.analytics.empty": "لا توجد حجوزات في هذه الفترة.",
    "admin.analytics.emptyAgents": "لا يوجد وكلاء أعمال.",
    "admin.analytics.disclaimer": "يتم احتساب الإجماليات في المتصفح من مجموعات payments و reservations و b2b_agents. الأرقام إرشادية والتحقق من جهة الخادم هو المرجع.",
    "admin.cms.title": "محتوى الموقع",
    "admin.cms.subtitle": "بانرات ووجهات وأسئلة شائعة وأدلة سفر ثنائية اللغة للموقع العام.",
    "admin.cms.refresh": "تحديث",
    "admin.cms.newEntry": "إدخال جديد",
    "admin.cms.kpiTotal": "إجمالي الإدخالات",
    "admin.cms.kpiPublished": "منشور",
    "admin.cms.kpiDraft": "مسودة",
    "admin.cms.kpiMissingAr": "ينقصه العربية",
    "admin.cms.editor": "محرر المحتوى",
    "admin.cms.editorBadge": "إنجليزي + عربي",
    "admin.cms.type": "نوع المحتوى",
    "admin.cms.banner": "بانر",
    "admin.cms.destination": "وجهة",
    "admin.cms.faq": "سؤال شائع",
    "admin.cms.guide": "دليل سفر",
    "admin.cms.slug": "المعرّف / المفتاح",
    "admin.cms.image": "رابط الصورة",
    "admin.cms.status": "الحالة",
    "admin.cms.published": "منشور",
    "admin.cms.draft": "مسودة",
    "admin.cms.titleEn": "العنوان (إنجليزي)",
    "admin.cms.titleAr": "العنوان (عربي)",
    "admin.cms.bodyEn": "النص (إنجليزي)",
    "admin.cms.bodyAr": "النص (عربي)",
    "admin.cms.cancel": "إلغاء",
    "admin.cms.save": "حفظ الإدخال",
    "admin.cms.all": "الكل",
    "admin.cms.actions": "إجراءات",
    "admin.cms.loading": "جارٍ تحميل المحتوى…",
    "admin.cms.empty": "لا توجد إدخالات محتوى بعد.",
    "admin.integrations.title": "التكاملات والتدقيق",
    "admin.integrations.subtitle": "صحة الخدمات ومصفوفة الأدوار وسجلات نشاط المشرفين غير القابلة للتغيير.",
    "admin.integrations.refresh": "تحديث",
    "admin.integrations.amadeus": "أماديوس GDS",
    "admin.integrations.amadeusSub": "البحث عن الرحلات و PNR",
    "admin.integrations.moyasar": "ويب هوك ميسر",
    "admin.integrations.moyasarSub": "إشعارات دفع الفواتير",
    "admin.integrations.auditFeed": "تدفق التدقيق",
    "admin.integrations.auditFeedSub": "آخر إجراء مشرف مسجل",
    "admin.integrations.eventCount": "الأحداث المحملة",
    "admin.integrations.eventCountSub": "من audit_logs",
    "admin.integrations.rbac": "مصفوفة أدوار الوصول",
    "admin.integrations.rbacBadge": "مرجع للقراءة فقط",
    "admin.integrations.capability": "الصلاحية",
    "admin.integrations.superAdmin": "مشرف أعلى",
    "admin.integrations.adminRole": "مشرف",
    "admin.integrations.agentRole": "وكيل",
    "admin.integrations.supportRole": "دعم",
    "admin.integrations.auditTrail": "نشاط المشرفين غير القابل للتغيير",
    "admin.integrations.actor": "المستخدم",
    "admin.integrations.action": "الإجراء",
    "admin.integrations.target": "الهدف",
    "admin.integrations.when": "الوقت",
    "admin.integrations.loading": "جارٍ تحميل سجل التدقيق…",
    "admin.integrations.empty": "لا توجد أحداث تدقيق مسجلة.",
    "admin.integrations.capDashboard": "عرض لوحة القيادة",
    "admin.integrations.capBookings": "إدارة الحجوزات",
    "admin.integrations.capRefunds": "اعتماد المبالغ المستردة",
    "admin.integrations.capPricing": "تعديل قواعد التسعير",
    "admin.integrations.capB2b": "إدارة وكلاء الأعمال",
    "admin.integrations.capUsers": "إدارة المستخدمين والأدوار",
    "admin.integrations.capAudit": "عرض سجل التدقيق",
    "admin.integrations.capSettings": "إعدادات المنصة",
    "admin.payments.title": "بوابة الدفع وسجل المعاملات",
    "admin.payments.subtitle": "عمليات التقاط SNB ePay / ميسر بصفتها مزود خدمة معتمداً من البنك الأهلي السعودي، والمدفوعات المعلقة وسجل المعاملات.",
    "admin.payments.refresh": "تحديث السجل",
    "admin.payments.captured": "الإيرادات الملتقطة",
    "admin.payments.capturedSub": "العمليات الملتقطة والمؤكدة من بوابة الدفع",
    "admin.payments.pending": "مدفوعات معلقة",
    "admin.payments.pendingSub": "جلسات دفع نشطة",
    "admin.payments.totalTx": "إجمالي المعاملات",
    "admin.payments.totalTxSub": "قيود سجل البوابة",
    "admin.payments.all": "جميع السجلات",
    "admin.payments.capturedTab": "ملتقطة",
    "admin.payments.pendingTab": "معلقة",
    "admin.payments.orderRef": "مرجع الطلب",
    "admin.payments.clientUid": "معرف العميل",
    "admin.payments.amount": "المبلغ",
    "admin.payments.status": "حالة البوابة",
    "admin.payments.createdAt": "تاريخ الإنشاء",
    "admin.payments.actions": "إجراءات",
    "admin.payments.loading": "جارٍ فحص سجل المعاملات…",
    "admin.payments.empty": "لا توجد معاملات تطابق الفلتر الحالي.",
    "admin.payments.error": "تعذر جلب سجلات الدفع من Firestore.",
    "admin.catalog.titleEn": "العنوان (بالإنجليزية)",
    "admin.catalog.titleAr": "العنوان (بالعربية)",
    "admin.catalog.category": "الفئة",
    "admin.catalog.package": "باقة",
    "admin.catalog.hotel": "فندق",
    "admin.catalog.umrah": "عمرة",
    "admin.catalog.offer": "عرض",
    "admin.catalog.flight": "رحلة",
    "admin.catalog.featured": "مميز",
    "admin.catalog.status": "الحالة",
    "admin.catalog.active": "نشط",
    "admin.catalog.inactive": "غير نشط",
    "admin.catalog.destination": "الوجهة",
    "admin.catalog.duration": "المدة",
    "admin.catalog.image": "رابط الصورة",
    "admin.catalog.airlineCode": "رمز شركة الطيران (IATA)",
    "admin.catalog.airlineLogo": "رابط شعار شركة الطيران",
    "admin.products.title": "إدارة المنتجات",
    "admin.products.addBtn": "إضافة منتج",
    "admin.products.formTitle": "إضافة منتج",
    "admin.products.prodTitle": "العنوان (بالإنجليزية)",
    "admin.products.tagline": "الوصف المختصر",
    "admin.products.airline": "شركة الطيران",
    "admin.products.flightCode": "رمز الرحلة / الباقة",
    "admin.products.dateDesc": "التاريخ / الوصف",
    "admin.products.image": "رابط الصورة",
    "admin.products.baseFare": "السعر الأساسي (ريال)",
    "admin.products.tax": "الضريبة (ريال)",
    "admin.products.total": "الإجمالي (ريال)",
    "admin.products.features": "المميزات (مفصولة بفواصل)",
    "admin.products.cancel": "إلغاء",
    "admin.products.save": "حفظ",
    "admin.products.colTitle": "العنوان",
    "admin.products.colAirline": "شركة الطيران",
    "admin.products.colFlight": "الرحلة",
    "admin.products.colDate": "التاريخ",
    "admin.products.colTotal": "الإجمالي",
    "admin.products.colActions": "إجراءات",
    "admin.products.loading": "جارٍ التحميل...",
    "admin.breadcrumb.hr": "الموارد البشرية",
    "admin.credentials.loading": "جارٍ تحميل المستندات...",
    "admin.hr.tabs.audit": "سجل التدقيق غير القابل للتغيير",
    "admin.hr.tabs.candidates": "مسار المرشحين",
    "admin.hr.tabs.dispatch": "توزيع الدعم والحجوزات",
    "admin.hr.title": "عمليات الموارد البشرية وقيادة المهام",
    "admin.invoice.labels.clientName": "اسم العميل / المنشأة",
    "admin.invoice.sections.clientDetails": "بيانات العميل",
    "admin.reservations.actions": "إجراءات",
    "admin.reservations.date": "التاريخ / الأهمية",
    "admin.reservations.email": "معلومات التواصل",
    "admin.reservations.loading": "جارٍ التحميل...",
    "admin.reservations.name": "الاسم / العميل",
    "admin.reservations.status": "الحالة",
    "admin.reservations.target": "الوجهة / الهدف",
    "admin.reservations.title": "طلبات الحجز",
    "admin.rewards.title": "نقاط ومكافآت دانة",
    "admin.sidebar.access": "التحكم بالوصول",
    "admin.users.tabs.admins": "المشرفون",
    "admin.users.tabs.all": "جميع المستخدمين",
    "admin.users.tabs.clients": "العملاء",
    "admin.users.title": "إدارة المستخدمين والوصول",
    "footer.placeholder": "أدخل بريدك الإلكتروني…",
    "admin.locale": "ar-SA",
    "admin.common.operationFailed": "تعذر تنفيذ العملية",
    "admin.common.na": "غير متوفر",
    "admin.action.edit": "تعديل",
    "admin.action.error": "خطأ",
    "admin.action.refresh": "تحديث",
    "admin.action.close": "إغلاق",
    "admin.status.open": "مفتوح",
    "admin.status.in_progress": "قيد التنفيذ",
    "admin.status.resolved": "تم الحل",
    "admin.status.escalated": "مُصعّد",
    "admin.status.new": "جديد",
    "admin.status.contacted": "تم التواصل",
    "admin.status.review": "قيد المراجعة",
    "admin.status.pending": "قيد الانتظار",
    "admin.status.approved": "موافق عليه",
    "admin.status.rejected": "مرفوض",
    "admin.status.active": "نشط",
    "admin.status.suspended": "موقوف",
    "admin.status.draft": "مسودة",
    "admin.status.processing": "قيد المعالجة",
    "admin.status.confirmed": "مؤكد",
    "admin.status.captured": "ملتقط",
    "admin.status.authorized": "مصرّح به",
    "admin.status.paid": "مدفوع",
    "admin.status.refunded": "مسترد",
    "admin.status.partially_refunded": "مسترد جزئياً",
    "admin.status.failed": "فشل",
    "admin.status.cancelled": "ملغي",
    "admin.status.issued": "صادر",
    "admin.status.unknown": "غير معروف",
    "admin.status.inactive": "غير نشط",
    "admin.status.completed": "مكتمل",
    "admin.status.authorised": "مصرّح به",
    "admin.type.flight": "رحلة طيران",
    "admin.type.visa": "تأشيرة",
    "admin.type.hotel": "فندق",
    "admin.type.package": "باقة",
    "admin.type.passport": "جواز سفر",
    "admin.type.inventory": "المخزون",
    "admin.type.corporate": "شركات",
    "admin.type.umrah": "عمرة",
    "admin.type.offer": "عرض",
    "admin.type.transport": "نقل",
    "admin.time.minutesAgo": "قبل {n} دقيقة",
    "admin.time.hoursAgo": "قبل {n} ساعة",
    "admin.time.daysAgo": "قبل {n} يوم",
    "admin.users.subtitle": "إدارة أدوار المنصة ومنح صلاحيات المشرف والتحكم في حالة الحساب.",
    "admin.users.searchPlaceholder": "ابحث بالاسم أو البريد الإلكتروني أو المعرف...",
    "admin.users.refresh": "تحديث المستخدمين",
    "admin.users.colUser": "المستخدم",
    "admin.users.colRole": "الدور",
    "admin.users.colStatus": "الحالة",
    "admin.users.colUid": "معرف المستخدم (UID)",
    "admin.users.colJoined": "تاريخ الانضمام",
    "admin.users.colActions": "إجراءات التحكم بالوصول",
    "admin.users.loading": "جارٍ تحميل المستخدمين...",
    "admin.users.tabs.staff": "الموظفون",
    "admin.users.tabs.agents": "الوكلاء",
    "admin.users.role.admin": "مشرف",
    "admin.users.role.staff": "موظف",
    "admin.users.role.agent": "وكيل",
    "admin.users.role.customer": "عميل",
    "admin.users.status.active": "نشط",
    "admin.users.status.suspended": "موقوف",
    "admin.users.you": "أنت",
    "admin.users.unnamed": "مستخدم بدون اسم",
    "admin.users.noEmail": "لا يوجد بريد إلكتروني",
    "admin.users.empty": "لا يوجد مستخدمون يطابقون الفلتر.",
    "admin.users.fetching": "جارٍ جلب دليل المستخدمين...",
    "admin.users.error": "تعذر تحميل المستخدمين. تأكد من منح صلاحيات المشرف.",
    "admin.users.activeSession": "الجلسة النشطة",
    "admin.users.promoteAdmin": "ترقية إلى مشرف",
    "admin.users.revokeAdmin": "إلغاء صلاحية المشرف",
    "admin.users.suspend": "إيقاف الحساب",
    "admin.users.reactivate": "إعادة تفعيل المستخدم",
    "admin.users.confirmPromote": "هل أنت متأكد من منح صلاحيات المشرف لهذا المستخدم؟",
    "admin.users.confirmRevoke": "هل أنت متأكد من إلغاء صلاحيات المشرف عن هذا المستخدم؟",
    "admin.users.confirmSuspend": "هل أنت متأكد من إيقاف حساب هذا المستخدم؟",
    "admin.users.confirmReactivate": "هل أنت متأكد من إعادة تفعيل حساب هذا المستخدم؟",
    "admin.users.confirmRoleChange": "هل تريد تغيير دور هذا المستخدم إلى {role}؟",
    "admin.users.roleUpdated": "تم تحديث الدور",
    "admin.users.roleUpdatedMsg": "تم تعيين دور المستخدم إلى {role}.",
    "admin.users.updateFailed": "تعذر التحديث",
    "admin.users.roleUpdateFailed": "تم رفض الإذن أو فشل تحديث الدور. تحقق من صلاحيات المشرف لديك.",
    "admin.users.statusChanged": "تم تغيير حالة الحساب",
    "admin.users.statusChangedMsg": "تم تغيير حالة المستخدم إلى {status}.",
    "admin.users.statusUpdateFailed": "تم رفض الإذن أو فشل تحديث الحالة.",
    "admin.users.roleSelectAria": "تعيين الدور",
    "admin.credentials.namePlaceholder": "مثال: ترخيص IATA، السجل التجاري",
    "admin.credentials.upload": "رفع",
    "admin.credentials.emptyTitle": "لم يتم رفع أي مستندات بعد",
    "admin.credentials.emptyDesc": "اضغط على \"إضافة مستند\" لرفع التراخيص أو المستندات.",
    "admin.credentials.typeImage": "صورة",
    "admin.credentials.typeDocument": "مستند",
    "admin.credentials.view": "عرض",
    "admin.credentials.confirmDelete": "حذف المستند: \"{name}\"؟ لا يمكن التراجع عن هذا الإجراء.",
    "admin.credentials.loadError": "تعذر تحميل المستندات من الخادم.",
    "admin.credentials.uploading": "جارٍ الرفع...",
    "admin.credentials.uploadError": "تعذر رفع المستند.",
    "admin.hotels.breadcrumb": "مركز الفنادق والحجوزات",
    "admin.hotels.title": "مركز الفنادق والحجوزات",
    "admin.hotels.subtitle": "إدارة مخزون الفنادق في المملكة وإحداثيات الموقع وقوائم البيانات الرئيسية.",
    "admin.hotels.addBtn": "إضافة فندق سعودي",
    "admin.hotels.masterTitle": "إعداد البيانات الرئيسية",
    "admin.hotels.masterDesc": "تحديث الخيارات العامة التي تُضاف تلقائياً إلى نماذج الحجز العامة.",
    "admin.hotels.destinationsLabel": "الوجهات (مفصولة بفواصل)",
    "admin.hotels.destinationsPlaceholder": "الرياض، جدة، العلا، مكة، المدينة",
    "admin.hotels.packagesLabel": "أنواع الباقات (مفصولة بفواصل)",
    "admin.hotels.packagesPlaceholder": "اقتصادية، أعمال، مميزة، مخصصة",
    "admin.hotels.budgetsLabel": "فئات الميزانية (مفصولة بفواصل)",
    "admin.hotels.budgetsPlaceholder": "أقل من 2000، 2000-5000، 5000-10000، أكثر من 20000",
    "admin.hotels.commitBtn": "حفظ البيانات الرئيسية",
    "admin.hotels.inventoryTitle": "مخزون الفنادق السعودية النشط",
    "admin.hotels.countSuffix": "فندق متتبع",
    "admin.hotels.countBadge": "{count} فندق متتبع",
    "admin.hotels.colName": "اسم الفندق",
    "admin.hotels.colCity": "المدينة (السعودية)",
    "admin.hotels.colDistrict": "الحي",
    "admin.hotels.colPrice": "السعر / الليلة",
    "admin.hotels.colCoords": "الإحداثيات (خط العرض، خط الطول)",
    "admin.hotels.colStatus": "الحالة",
    "admin.hotels.colActions": "إجراءات",
    "admin.hotels.loading": "جارٍ المزامنة مع مخزون Firestore...",
    "admin.hotels.empty": "لا توجد فنادق مسجلة في قاعدة البيانات.",
    "admin.hotels.error": "تعذر الاتصال. لم يتم تحميل الفنادق.",
    "admin.hotels.modalTitle": "تسجيل فندق سعودي جديد",
    "admin.hotels.nameLabel": "اسم الفندق",
    "admin.hotels.namePlaceholder": "مثال: ريتز كارلتون الرياض",
    "admin.hotels.cityLabel": "المدينة (داخل المملكة)",
    "admin.hotels.city.riyadh": "الرياض",
    "admin.hotels.city.jeddah": "جدة",
    "admin.hotels.city.alula": "العلا",
    "admin.hotels.city.makkah": "مكة المكرمة",
    "admin.hotels.city.madinah": "المدينة المنورة",
    "admin.hotels.districtLabel": "الحي / المنطقة",
    "admin.hotels.districtPlaceholder": "مثال: منطقة الهدا",
    "admin.hotels.priceLabel": "السعر لليلة (ريال)",
    "admin.hotels.pricePlaceholder": "1500 ريال",
    "admin.hotels.ratingLabel": "التقييم",
    "admin.hotels.latLabel": "خط العرض",
    "admin.hotels.lngLabel": "خط الطول",
    "admin.hotels.saveBtn": "حفظ الفندق",
    "admin.hotels.offline": "غير متاح",
    "admin.hotels.deleteTitle": "إيقاف الفندق",
    "admin.hotels.deleteConfirm": "هل أنت متأكد من إيقاف هذا الفندق؟",
    "admin.hotels.payloadCommitted": "تم حفظ البيانات",
    "admin.hotels.payloadCommittedMsg": "تم تحديث إعدادات الحجز الرئيسية بنجاح.",
    "admin.hotels.payloadFailedMsg": "تعذر حفظ الإعدادات الرئيسية في Firestore.",
    "admin.hotels.hotelLogged": "تم تسجيل الفندق",
    "admin.hotels.hotelLoggedMsg": "تمت إضافة {name} في قطاع {city} بنجاح.",
    "admin.hotels.hotelFailed": "تعذرت الإضافة",
    "admin.hotels.hotelFailedMsg": "تعذر تسجيل الفندق.",
    "admin.hotels.nodeDecommissioned": "تم إيقاف الفندق",
    "admin.hotels.nodeDecommissionedMsg": "تم حذف سجل الفندق من قاعدة البيانات.",
    "admin.hotels.purgeFailed": "تعذر الحذف",
    "admin.hotels.purgeFailedMsg": "تعذر حذف سجل الفندق.",
    "admin.hotels.operationFailed": "تعذر تنفيذ العملية",
    "admin.hr.tasksTitle": "المهام النشطة وغير المسندة",
    "admin.hr.colTypeId": "النوع / المعرف",
    "admin.hr.colClient": "العميل / التواصل",
    "admin.hr.colStaff": "الموظف المسؤول",
    "admin.hr.colStatus": "الحالة",
    "admin.hr.colAction": "الإجراء",
    "admin.hr.loadingTasks": "جارٍ تحميل قائمة المهام...",
    "admin.hr.tasksEmpty": "لا توجد مهام معلقة في قائمة الانتظار.",
    "admin.hr.tasksError": "تعذر تحميل بيانات المهام.",
    "admin.hr.auditTitle": "سجل إجراءات الموظفين",
    "admin.hr.colActor": "المنفذ",
    "admin.hr.colActionCol": "الإجراء",
    "admin.hr.colTarget": "المورد المستهدف",
    "admin.hr.colTimestamp": "الوقت",
    "admin.hr.loadingAudit": "جارٍ تحميل سجل الإجراءات...",
    "admin.hr.auditEmpty": "لا توجد سجلات تدقيق مسجلة.",
    "admin.hr.atsTitle": "طلبات المتعاونين والموظفين الجديدة",
    "admin.hr.colApplicant": "اسم المتقدم",
    "admin.hr.colEmail": "البريد الإلكتروني",
    "admin.hr.colCategory": "الفئة",
    "admin.hr.colActions": "إجراءات",
    "admin.hr.loadingCandidates": "جارٍ تحميل طلبات التوظيف...",
    "admin.hr.candidatesEmpty": "لا توجد طلبات توظيف معلقة.",
    "admin.hr.typeSupport": "تذكرة دعم",
    "admin.hr.typeReservation": "حجز",
    "admin.hr.unassigned": "-- غير مسند --",
    "admin.hr.noSummary": "لا يوجد ملخص",
    "admin.hr.claimTitle": "استلام المهمة (إسناد إليّ)",
    "admin.hr.cycleTitle": "تغيير حالة المهمة",
    "admin.hr.taskReassigned": "تمت إعادة إسناد المهمة",
    "admin.hr.taskReassignedMsg": "تم الإسناد إلى {email}",
    "admin.hr.ownershipLocked": "تم استلام المهمة",
    "admin.hr.ownershipLockedMsg": "تم استلام المهمة بنجاح.",
    "admin.hr.statusUpdated": "تم تحديث الحالة",
    "admin.hr.statusUpdatedMsg": "تم تغيير حالة المهمة إلى {status}",
    "admin.hr.updateFailed": "تعذر التحديث",
    "admin.hr.updateFailedMsg": "تم رفض الكتابة في Firestore.",
    "admin.hr.applicant": "متقدم",
    "admin.hr.na": "غير متوفر",
    "admin.hr.generalFreelancer": "متعاون عام",
    "admin.hr.approveCandidate": "اعتماد المتقدم",
    "admin.hr.recent": "حديث",
    "admin.hr.system": "النظام",
    "admin.invoice.title": "مولّد الفواتير",
    "admin.invoice.breadcrumb.financials": "المالية",
    "admin.invoice.breadcrumb.current": "فاتورة جديدة",
    "admin.invoice.exportPdf": "تصدير PDF",
    "admin.invoice.issueBtn": "إصدار الفاتورة",
    "admin.invoice.labels.clientEmail": "بريد العميل الإلكتروني",
    "admin.invoice.labels.issueDate": "تاريخ الإصدار",
    "admin.invoice.labels.dueDate": "تاريخ الاستحقاق",
    "admin.invoice.labels.taxRate": "نسبة الضريبة (%)",
    "admin.invoice.labels.discount": "الخصم (ريال)",
    "admin.invoice.labels.invoiceNo": "رقم الفاتورة:",
    "admin.invoice.labels.billTo": "الفاتورة إلى:",
    "admin.invoice.placeholders.clientName": "مثال: شركة الأفق",
    "admin.invoice.placeholders.clientEmail": "billing@example.com",
    "admin.invoice.sections.lineItems": "بنود الفاتورة",
    "admin.invoice.sections.settings": "الإعدادات",
    "admin.invoice.addItem": "+ إضافة بند",
    "admin.invoice.paper.companyName": "مؤسسة دانه عبدالله الدرع للتجارة",
    "admin.invoice.paper.companyAddress": "الجوف – دومة الجندل، المملكة العربية السعودية",
    "admin.invoice.paper.title": "فاتورة",
    "admin.invoice.paper.footer": "شكراً لاختياركم دانة للسياحة والسفر. يرجى السداد قبل تاريخ الاستحقاق.",
    "admin.invoice.col.description": "الوصف",
    "admin.invoice.col.qty": "الكمية",
    "admin.invoice.col.unitPrice": "سعر الوحدة",
    "admin.invoice.col.amount": "المبلغ",
    "admin.invoice.totals.subtotal": "المجموع الفرعي:",
    "admin.invoice.totals.discount": "الخصم:",
    "admin.invoice.totals.tax": "الضريبة",
    "admin.invoice.totals.totalDue": "الإجمالي المستحق:",
    "admin.invoice.builder.description": "الوصف",
    "admin.invoice.builder.qty": "الكمية",
    "admin.invoice.builder.price": "السعر (ريال)",
    "admin.invoice.builder.descPlaceholder": "تذكرة طيران...",
    "admin.invoice.preview.clientName": "اسم العميل",
    "admin.invoice.preview.clientEmail": "client@email.com",
    "admin.invoice.processing": "جارٍ المعالجة...",
    "admin.invoice.savedTitle": "تم إصدار الفاتورة",
    "admin.invoice.savedMsg": "تم حفظ الفاتورة #{id} بنجاح.",
    "admin.invoice.saveFailedTitle": "تعذر الحفظ",
    "admin.invoice.saveFailedMsg": "حدث خطأ أثناء حفظ الفاتورة في قاعدة البيانات.",
    "admin.invoice.dbOffline": "خطأ في النظام: اتصال قاعدة البيانات غير متاح.",
    "admin.invoice.alertSuccess": "تم بنجاح: إصدار الفاتورة {id} وحفظها.",
    "admin.invoice.alertError": "حدث خطأ أثناء حفظ الفاتورة. راجع سجل وحدة التحكم.",
    "admin.packagesCenter.empty": "لا توجد باقات أو تم رفض الإذن على المجموعات. راجع سجل وحدة التحكم.",
    "admin.packagesCenter.editFormTitle": "تعديل الباقة",
    "admin.packagesCenter.confirmDelete": "حذف هذه الباقة؟",
    "admin.packagesCenter.source_inventory": "المخزون",
    "admin.packagesCenter.source_products": "غرفة المنتجات",
    "admin.reservations.total": "الإجمالي",
    "admin.reservations.newCount": "جديد",
    "admin.reservations.modalTitle": "تفاصيل الطلب",
    "admin.reservations.close": "إغلاق",
    "admin.reservations.markProcessed": "تحديد كمعالج",
    "admin.reservations.empty": "لا توجد طلبات حجز.",
    "admin.reservations.error": "تعذر تحميل البيانات.",
    "admin.reservations.viewDetails": "عرض التفاصيل الكاملة",
    "admin.reservations.markContacted": "تحديد كتم التواصل",
    "admin.reservations.processing": "جارٍ المعالجة...",
    "admin.reservations.field.fullName": "الاسم الكامل",
    "admin.reservations.field.name": "الاسم",
    "admin.reservations.field.clientName": "اسم العميل",
    "admin.reservations.field.phone": "الهاتف",
    "admin.reservations.field.email": "البريد الإلكتروني",
    "admin.reservations.field.destination": "الوجهة",
    "admin.reservations.field.travelDate": "تاريخ السفر",
    "admin.reservations.field.packageType": "نوع الباقة",
    "admin.reservations.field.budget": "الميزانية",
    "admin.reservations.field.travellers": "عدد المسافرين",
    "admin.reservations.field.notes": "الملاحظات",
    "admin.reservations.field.urgency": "درجة الأهمية",
    "admin.reservations.field.loc": "الموقع",
    "admin.reservations.field.doc": "المستند",
    "admin.rewards.adjustBtn": "تعديل نقاط المستخدم",
    "admin.rewards.breadcrumb.loyalty": "الولاء",
    "admin.rewards.breadcrumb.current": "إدارة المكافآت",
    "admin.rewards.kpiTotalPoints": "إجمالي النقاط المتداولة",
    "admin.rewards.kpiTotalPointsSub": "لجميع المستخدمين المسجلين",
    "admin.rewards.kpiTotalTx": "إجمالي المعاملات",
    "admin.rewards.kpiTotalTxSub": "قيود تدقيق المكافآت",
    "admin.rewards.kpiActiveEarners": "الكاسبون النشطون",
    "admin.rewards.kpiActiveEarnersSub": "المستخدمون برصيد أكبر من صفر",
    "admin.rewards.userBalances": "أرصدة المستخدمين",
    "admin.rewards.colUserName": "اسم المستخدم",
    "admin.rewards.colEmail": "البريد الإلكتروني",
    "admin.rewards.colPoints": "النقاط",
    "admin.rewards.colStatus": "الحالة",
    "admin.rewards.loadingUsers": "جارٍ تحميل المستخدمين...",
    "admin.rewards.txLog": "سجل معاملات المكافآت",
    "admin.rewards.colUidSource": "المعرف / المصدر",
    "admin.rewards.colType": "النوع",
    "admin.rewards.colTimestamp": "الوقت",
    "admin.rewards.loadingTx": "جارٍ تحميل المعاملات...",
    "admin.rewards.modalTitle": "تعديل النقاط يدوياً",
    "admin.rewards.selectUser": "اختر المستخدم",
    "admin.rewards.chooseUser": "-- اختر المستخدم --",
    "admin.rewards.actionType": "نوع الإجراء",
    "admin.rewards.earnOption": "إضافة (منح نقاط)",
    "admin.rewards.redeemOption": "خصم (استبدال نقاط)",
    "admin.rewards.pointsAmount": "عدد النقاط",
    "admin.rewards.pointsPlaceholder": "مثال: 100",
    "admin.rewards.sourceReason": "المصدر / السبب",
    "admin.rewards.sourcePlaceholder": "مثال: مكافأة إدارية",
    "admin.rewards.cancel": "إلغاء",
    "admin.rewards.execute": "تنفيذ التعديل",
    "admin.rewards.dbError": "خطأ في قاعدة البيانات",
    "admin.rewards.dbErrorMsg": "تعذر جلب بيانات المكافآت.",
    "admin.rewards.processing": "جارٍ المعالجة",
    "admin.rewards.processingMsg": "جارٍ تنفيذ معاملة النقاط الآمنة...",
    "admin.rewards.updated": "تم تحديث النقاط",
    "admin.rewards.updatedMsg": "تم تعديل نقاط المستخدم وتسجيل المعاملة بنجاح.",
    "admin.rewards.failed": "تعذر تنفيذ العملية",
    "admin.rewards.userNotFound": "المستخدم غير موجود!",
    "admin.rewards.na": "غير متوفر",
    "admin.rewards.ptsUnit": "نقطة",
    "admin.rewards.srcLabel": "المصدر:",
    "admin.rewards.manual": "يدوي",
    "admin.rewards.recent": "حديث",
    "admin.rewards.system": "النظام",
    "admin.rewards.earn": "إضافة",
    "admin.rewards.redeem": "خصم",
    "admin.rewards.emptyUsers": "لا يوجد مستخدمون.",
    "admin.rewards.emptyTx": "لا توجد معاملات مكافآت مسجلة.",
    "admin.products.phTitle": "باقة شاملة فاخرة",
    "admin.products.phTagline": "باقة سياحية",
    "admin.products.phDestination": "دبي، الإمارات",
    "admin.products.phDuration": "5 أيام / 4 ليالٍ",
    "admin.products.phAirline": "الخطوط السعودية (SV 782)",
    "admin.products.phDate": "15 أغسطس 2026",
    "admin.products.phFeatures": "منتجع 5 نجوم، مطاعم فاخرة، سفاري",
    "admin.products.empty": "لا توجد منتجات في غرفة المنتجات.",
    "admin.products.editFormTitle": "تعديل المنتج",
    "admin.products.retrieveFailed": "خطأ",
    "admin.products.retrieveFailedMsg": "تعذر جلب سجل المنتج.",
    "admin.products.confirmDelete": "هل أنت متأكد من حذف هذا المنتج؟",
    "admin.products.deletedTitle": "تم حذف المنتج",
    "admin.products.deletedMsg": "تم حذف السجل من Firestore.",
    "admin.products.deleteFailed": "تعذر الحذف",
    "admin.products.deleteFailedMsg": "تعذر حذف المنتج.",
    "admin.products.updatedTitle": "تم تحديث المنتج",
    "admin.products.updatedMsg": "تم تعديل إعدادات المنتج بنجاح.",
    "admin.products.createdTitle": "تم إنشاء المنتج",
    "admin.products.createdMsg": "تمت إضافة منتج جديد إلى الكتالوج بنجاح.",
    "admin.products.saveFailedMsg": "تعذر حفظ بيانات المنتج في Firestore.",
    "admin.inventory.searchPlaceholder": "ابحث في المخزون...",
    "admin.inventory.loading": "جارٍ التحميل...",
    "admin.inventory.empty": "لا توجد عناصر في المخزون.",
    "admin.inventory.noMatch": "لا توجد عناصر تطابق بحثك.",
    "admin.inventory.loadError": "تعذر التحميل.",
    "admin.inventory.editFormTitle": "تعديل عنصر المخزون",
    "admin.inventory.saveFailed": "تعذر الحفظ",
    "admin.inventory.saveFailedMsg": "تعذر حفظ عنصر المخزون.",
    "admin.payments.openInvoice": "فتح فاتورة الدفع",
    "admin.kpi.awaitingCount": "{count} بانتظار الإصدار",
    "admin.kpi.requireAction": "{count} بحاجة إلى إجراء",
    "admin.kpi.totalInQueue": "الإجمالي في قائمة الانتظار",
    "admin.kpi.totalClients": "+{count} إجمالي",
    "admin.kpi.registeredUsers": "المستخدمون المسجلون",
    "admin.bookings.empty": "لا توجد حجوزات.",
    "admin.bookings.loading": "جارٍ جلب قائمة الحجوزات...",
    "admin.bookings.error": "انقطع الاتصال بقاعدة البيانات. جارٍ إعادة المحاولة...",
    "admin.bookings.visaService": "خدمة تأشيرات",
    "admin.bookings.passportService": "خدمة جوازات",
    "admin.bookings.approvedTitle": "تم الاعتماد",
    "admin.bookings.approvedMsg": "تم تحديث حالة السجل بنجاح.",
    "admin.bookings.approveError": "تعذر اعتماد هذا السجل.",
    "admin.bookings.confirmDelete": "حذف هذا السجل نهائياً؟",
    "admin.bookings.deletedTitle": "تم الحذف",
    "admin.bookings.deletedMsg": "تم حذف السجل من Firestore.",
    "admin.bookings.deleteError": "تعذر حذف هذا السجل.",
    "admin.bookings.detailsError": "تعذر تحميل تفاصيل الحجز.",
    "admin.activity.empty": "لا يوجد نشاط حديث.",
    "admin.activity.systemAdmin": "مشرف النظام",
    "admin.activity.on": "على",
    "admin.pipeline.new": "الطلبات المقدمة",
    "admin.pipeline.review": "مراجعة المستندات",
    "admin.pipeline.embassy": "التقديم للسفارة",
    "admin.pipeline.approved": "الموافق عليها (هذا الشهر)",
    "admin.pipeline.rejected": "مرفوضة / إعادة تقديم",
    "admin.pipeline.activeCount": "{count} نشط",
    "admin.pipeline.requestsCount": "{count} طلب",
    "admin.agents.unnamed": "بدون اسم",
    "admin.agents.roleLabel": "وكيل",
    "admin.agents.bookingsCount": "{count} حجز",
    "admin.chart.revenueLabel": "الإيرادات (ريال)",
    "admin.chart.rangeSummary": "آخر {days} يوماً · إجمالي {total} ريال",
    "admin.export.compilingTitle": "جارٍ تجهيز التقرير",
    "admin.export.compilingMsg": "جارٍ استخراج بيانات العمليات لتصدير CSV...",
    "admin.export.completeTitle": "اكتمل التصدير",
    "admin.export.completeMsg": "تم تنزيل تقرير CSV بنجاح.",
    "admin.export.failedTitle": "تعذر التصدير",
    "admin.export.failedMsg": "تعذر تجهيز سجلات CSV من Firestore.",
    "admin.export.printTitle": "جارٍ تجهيز الطباعة",
    "admin.export.printMsg": "جارٍ تهيئة التخطيط لتصدير PDF...",
    "admin.manual.promptRoute": "أدخل المسار / الوجهة (مثال: RUH ← JED أو رحلة القاهرة):",
    "admin.manual.promptAmount": "أدخل المبلغ الإجمالي (ريال):",
    "admin.manual.promptEmail": "أدخل بريد العميل الإلكتروني:",
    "admin.manual.executingTitle": "جارٍ التنفيذ",
    "admin.manual.executingMsg": "جارٍ كتابة سجل الحجز اليدوي في Firestore...",
    "admin.manual.clientFallback": "عميل حجز يدوي",
    "admin.manual.securedTitle": "تم تأكيد الحجز",
    "admin.manual.securedMsg": "تم تسجيل الحجز اليدوي في قاعدة البيانات.",
    "admin.manual.failedMsg": "تعذر حفظ الحجز اليدوي.",
    "admin.visa.promptApplicant": "أدخل الاسم الكامل لمقدم الطلب:",
    "admin.visa.promptPassport": "أدخل رقم جواز السفر:",
    "admin.visa.processingTitle": "جارٍ معالجة التأشيرة",
    "admin.visa.processingMsg": "جارٍ إضافة الطلب إلى قائمة التأشيرات...",
    "admin.visa.defaultDestination": "تأشيرة المملكة العربية السعودية",
    "admin.visa.queuedTitle": "تم تسجيل التأشيرة",
    "admin.visa.queuedMsg": "تم توجيه الطلب إلى مرحلة مراجعة المستندات.",
    "admin.visa.queueFailedTitle": "تعذر الإضافة",
    "admin.visa.queueFailedMsg": "تعذر تسجيل طلب التأشيرة.",
    "admin.clients.promptName": "أدخل الاسم الكامل للعميل:",
    "admin.clients.promptEmail": "أدخل بريد العميل الإلكتروني:",
    "admin.clients.registeringTitle": "جارٍ التسجيل",
    "admin.clients.registeringMsg": "جارٍ إنشاء سجل العميل في الدليل...",
    "admin.clients.addedTitle": "تمت إضافة العميل",
    "admin.clients.addedMsg": "تم إنشاء الملف الجديد في دليل المستخدمين.",
    "admin.clients.failedTitle": "تعذر التسجيل",
    "admin.clients.failedMsg": "تعذر إنشاء سجل المستخدم.",
    "admin.flights.promptOrigin": "أدخل رمز مطار المغادرة (مثال: RUH):",
    "admin.flights.promptDestination": "أدخل رمز مطار الوصول (مثال: JED):",
    "admin.flights.promptDate": "أدخل تاريخ المغادرة (YYYY-MM-DD):",
    "admin.flights.pingTitle": "استعلام GDS",
    "admin.flights.pingMsg": "جارٍ الاستعلام من أماديوس للرحلات المباشرة...",
    "admin.flights.connectedTitle": "تم الاتصال بـ GDS",
    "admin.flights.connectedMsg": "تم العثور على {count} رحلة مباشرة متاحة من {origin} إلى {destination}.",
    "admin.flights.noResultsTitle": "لا توجد نتائج",
    "admin.flights.noResultsMsg": "لم تُرجع GDS أي رحلات مطابقة للمعايير.",
    "admin.flights.errorTitle": "خطأ في GDS",
    "admin.flights.errorMsg": "تعذر الاتصال بنقطة خدمة أماديوس."
  }
};

// ---------- GLOBALS EXPOSED IMMEDIATELY ON LOAD ----------

// 1. Core Formatters
window.formatSAR = function(amount) {
    const num = Number(amount) || 0;
    return new Intl.NumberFormat('en-SA', { 
        style: 'currency', 
        currency: 'SAR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(num);
};

// 2. Toast System
const toastIcons = { success: 'fa-check-circle', warn: 'fa-triangle-exclamation', warning: 'fa-triangle-exclamation', error: 'fa-xmark-circle', info: 'fa-circle-info' };

function escapeAdminHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function getToastContainer() {
  let container = document.getElementById('toast-container') || document.getElementById('global-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.setAttribute('role', 'status');
    container.setAttribute('aria-live', 'polite');
    container.style.cssText = 'position:fixed;bottom:20px;inset-inline-end:20px;z-index:9999;display:grid;gap:10px;';
    document.body.appendChild(container);
  }
  return container;
}

// Supports both showToast(type, title, message, duration) and legacy showToast(message, type).
window.showToast = function (typeOrMessage, titleOrType, message, duration = 4000) {
  const knownTypes = ['success', 'warn', 'warning', 'error', 'info'];
  let type = 'info';
  let title = '';
  let msg = '';

  if (knownTypes.indexOf(typeOrMessage) === -1 && knownTypes.indexOf(titleOrType) !== -1) {
    msg = String(typeOrMessage == null ? '' : typeOrMessage);
    type = titleOrType;
  } else {
    type = knownTypes.indexOf(typeOrMessage) !== -1 ? typeOrMessage : 'info';
    title = titleOrType != null ? String(titleOrType) : '';
    msg = message != null ? String(message) : '';
  }

  const normalizedType = type === 'warning' ? 'warn' : type;
  const container = getToastContainer();
  const toast = document.createElement('div');
  toast.className = 'toast-item ' + normalizedType;
  toast.innerHTML =
    '<div class="toast-icon ' + normalizedType + '"><i class="fas ' + (toastIcons[type] || toastIcons.info) + '"></i></div>' +
    '<div style="flex:1;min-width:0;">' +
      (title ? '<div class="toast-title">' + escapeAdminHtml(title) + '</div>' : '') +
      '<div class="toast-msg">' + escapeAdminHtml(msg) + '</div>' +
    '</div>' +
    '<button type="button" class="toast-close" aria-label="Close"><i class="fas fa-times"></i></button>';
  toast.querySelector('.toast-close').addEventListener('click', () => toast.remove());
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 380);
  }, duration);
};

// 3. I18N Engine
function applyTranslations(lang) {
  const dict = danahI18n[lang] || danahI18n.en;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    if (dict[key] !== undefined) el.textContent = dict[key];
  });
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    const key = el.getAttribute('data-i18n-html');
    if (dict[key] !== undefined) el.innerHTML = dict[key];
  });
  document.querySelectorAll('[data-i18n-alt]').forEach(el => {
    const key = el.getAttribute('data-i18n-alt');
    if (dict[key] !== undefined) el.setAttribute('alt', dict[key]);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    if (dict[key] !== undefined) el.setAttribute('placeholder', dict[key]);
  });
  document.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
    const key = el.getAttribute('data-i18n-aria-label');
    if (dict[key] !== undefined) el.setAttribute('aria-label', dict[key]);
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const key = el.getAttribute('data-i18n-title');
    if (dict[key] !== undefined) el.setAttribute('title', dict[key]);
  });
}

window.danahT = function (key, fallback) {
  const lang = document.documentElement.getAttribute('lang') || localStorage.getItem('danah-lang') || 'en';
  const dict = danahI18n[lang] || danahI18n.en;
  const value = dict ? dict[key] : undefined;
  return (value === undefined || value === null || value === '') ? (fallback !== undefined ? fallback : key) : value;
};

window.switchLang = function(lang) {
  document.documentElement.setAttribute('lang', lang);
  document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
  localStorage.setItem('danah-lang', lang);
  applyTranslations(lang);
  window.dispatchEvent(new CustomEvent('danah-lang-change', { detail: { lang } }));
};

// 4. Dropdowns, Notifications, Command Palette & Utilities
let isDark = document.documentElement.getAttribute('data-theme') === 'dark';
window.toggleTheme = () => {
  isDark = !isDark;
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const themeIcon = document.getElementById('theme-icon');
  if (themeIcon) themeIcon.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
};

function closeAllAdminMenus(except) {
  document.querySelectorAll('.notif-dropdown.open').forEach((dd) => {
    if (dd === except) return;
    dd.classList.remove('open');
  });
  const notifBtn = document.getElementById('notif-btn');
  if (notifBtn && (!except || !except.classList.contains('open'))) {
    notifBtn.setAttribute('aria-expanded', 'false');
  }
}

function closeNotif() {
  const dd = document.getElementById('notif-dropdown');
  const btn = document.getElementById('notif-btn');
  if (dd) dd.classList.remove('open');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

window.toggleNotif = (forceState) => {
  const dd = document.getElementById('notif-dropdown');
  const btn = document.getElementById('notif-btn');
  if (!dd) return;
  const open = typeof forceState === 'boolean' ? forceState : !dd.classList.contains('open');
  closeAllAdminMenus(dd);
  dd.classList.toggle('open', open);
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
};

function initNotifCenter() {
  const badge = document.getElementById('notif-badge');
  const markRead = document.getElementById('notif-mark-read');
  if (badge && localStorage.getItem('danah-admin-notif-read') === '1') badge.style.display = 'none';
  if (markRead) {
    markRead.addEventListener('click', () => {
      if (badge) badge.style.display = 'none';
      try { localStorage.setItem('danah-admin-notif-read', '1'); } catch (_) {}
      closeNotif();
      window.showToast('info', 'Notifications', window.danahT('admin.notif.markedRead', 'All notifications marked as read.'));
    });
  }
}

/* -------- Command palette (searchable admin navigation) -------- */
let cmdItems = [];
let cmdActiveIndex = 0;

function collectCmdItems() {
  const items = [];
  document.querySelectorAll('.dash-nav .dash-link').forEach((link) => {
    const href = link.getAttribute('href');
    if (!href) return;
    const labelEl = link.querySelector('.link-text') || link;
    const label = (labelEl.textContent || '').trim();
    if (!label) return;
    const iconEl = link.querySelector('i');
    const icon = iconEl ? iconEl.className.replace(/^fas\s+/, '') : 'fa-link';
    items.push({ type: 'link', label, href, icon });
  });
  [
    { fn: 'openManualBookingModal', key: 'admin.cmd.newBooking', fallback: 'New Manual Booking', icon: 'fa-plus-circle' },
    { fn: 'openVisaProcessor', key: 'admin.cmd.visa', fallback: 'Process Visa Application', icon: 'fa-passport' },
    { fn: 'openAddClientModal', key: 'admin.cmd.addClient', fallback: 'Register New Client', icon: 'fa-user-plus' },
    { fn: 'exportOperationsCSV', key: 'admin.cmd.export', fallback: 'Export Report', icon: 'fa-file-export' }
  ].forEach((action) => {
    if (typeof window[action.fn] !== 'function') return;
    items.push({
      type: 'action',
      label: window.danahT(action.key, action.fallback),
      icon: action.icon,
      run: () => window[action.fn]()
    });
  });
  return items;
}

function renderCmdResults(query) {
  const results = document.getElementById('cmdpal-results');
  if (!results) return;
  const q = String(query || '').trim().toLowerCase();
  const filtered = cmdItems.filter((item) => !q || item.label.toLowerCase().indexOf(q) !== -1);
  cmdActiveIndex = 0;

  if (!filtered.length) {
    results.innerHTML = '<div class="cmdpal-empty">' + escapeAdminHtml(window.danahT('admin.cmd.empty', 'No matching pages or actions.')) + '</div>';
    return;
  }

  results.innerHTML =
    '<div class="cmdpal-group-label">' + escapeAdminHtml(window.danahT('admin.cmd.pages', 'Pages & Actions')) + '</div>' +
    filtered.map((item, index) =>
      '<button type="button" class="cmdpal-item' + (index === 0 ? ' is-active' : '') + '" data-cmd-index="' + index + '">' +
        '<i class="fas ' + escapeAdminHtml(item.icon) + '" aria-hidden="true"></i>' +
        '<span>' + escapeAdminHtml(item.label) + '</span>' +
      '</button>'
    ).join('');

  results.querySelectorAll('.cmdpal-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.getAttribute('data-cmd-index'), 10);
      runCmdItem(filtered[idx]);
    });
  });
  results._filtered = filtered;
}

function runCmdItem(item) {
  if (!item) return;
  window.closeCmdPal();
  if (item.type === 'action' && typeof item.run === 'function') {
    item.run();
    return;
  }
  if (item.href) {
    if (typeof window.danahAdminNavigate === 'function' && !/^https?:|^mailto:/i.test(item.href)) {
      window.danahAdminNavigate(item.href);
    } else {
      window.location.href = item.href;
    }
  }
}

function updateCmdActiveUI() {
  const results = document.getElementById('cmdpal-results');
  if (!results) return;
  const buttons = results.querySelectorAll('.cmdpal-item');
  buttons.forEach((btn, idx) => btn.classList.toggle('is-active', idx === cmdActiveIndex));
  const active = buttons[cmdActiveIndex];
  if (active && typeof active.scrollIntoView === 'function') active.scrollIntoView({ block: 'nearest' });
}

window.openCmdPal = () => {
  const cmdpal = document.getElementById('cmdpal');
  if (!cmdpal) return;
  closeAllAdminMenus();
  closeNotif();
  cmdItems = collectCmdItems();
  const input = document.getElementById('cmdpal-input');
  cmdpal.classList.add('open');
  if (input) {
    input.value = '';
    renderCmdResults('');
    setTimeout(() => input.focus(), 30);
  } else {
    renderCmdResults('');
  }
};

window.closeCmdPal = () => {
  document.getElementById('cmdpal')?.classList.remove('open');
};

function initCommandPalette() {
  const input = document.getElementById('cmdpal-input');
  if (!input) return;
  input.addEventListener('input', () => renderCmdResults(input.value));
  input.addEventListener('keydown', (e) => {
    const results = document.getElementById('cmdpal-results');
    const filtered = (results && results._filtered) || [];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!filtered.length) return;
      cmdActiveIndex = (cmdActiveIndex + 1) % filtered.length;
      updateCmdActiveUI();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!filtered.length) return;
      cmdActiveIndex = (cmdActiveIndex - 1 + filtered.length) % filtered.length;
      updateCmdActiveUI();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runCmdItem(filtered[cmdActiveIndex]);
    }
  });
  renderCmdResults('');
}

window.adminLogout = async () => {
  try {
    const auth = window.DanahFirebase?.auth;
    if (auth) {
      const { signOut } = await import("https://www.gstatic.com/firebasejs/12.14.0/firebase-auth.js");
      await signOut(auth);
    }
    if (window.showToast) window.showToast('info', 'Signed Out', 'Terminated administrative session.');
    setTimeout(() => { window.location.replace('/login/'); }, 500);
  } catch (err) {
    console.error("Logout error:", err);
    window.location.replace('/login/');
  }
};

// ---------- INIT LOGIC ----------
(function initLang() {
  const saved = localStorage.getItem('danah-lang') || 'en';
  window.switchLang(saved);
})();

function updateClock() {
  const now = new Date();
  const clk = document.getElementById('clock-display');
  if (clk) clk.textContent = now.toLocaleTimeString('en-SA', { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false });
}
setInterval(updateClock, 1000);

// ---------- EVENT LISTENERS ----------
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); window.openCmdPal(); }
  if (e.key === 'Escape') {
    window.closeCmdPal();
    closeNotif();
    if (typeof window.closeAdminSidebar === 'function') window.closeAdminSidebar();
  }
});

document.addEventListener('click', e => {
  if (e.target.id === 'cmdpal') window.closeCmdPal();
  if (!e.target.closest('#notif-btn') && !e.target.closest('#notif-dropdown')) {
    closeNotif();
  }
});

window.addEventListener('load', () => {
  const preloader = document.getElementById('preloader');
  if (preloader) {
    preloader.style.opacity = '0';
    preloader.style.transition = 'opacity 0.5s ease';
    setTimeout(() => preloader.remove(), 500); 
  }
  updateClock();
});

// ---------- PROTECTED DOM UI LOGIC ----------
document.addEventListener('DOMContentLoaded', () => {
  initCommandPalette();
  initNotifCenter();

  // Cursor
  const dot = document.getElementById('cursor-dot');
  const ring = document.getElementById('cursor-ring');
  if (dot && ring) {
    document.addEventListener('mousemove', e => {
      dot.style.left = e.clientX + 'px';
      dot.style.top = e.clientY + 'px';
      ring.style.left = e.clientX + 'px';
      ring.style.top = e.clientY + 'px';
    });
  }

  // ==========================================
  // SIDEBAR DRAWER (desktop collapse + mobile slide-over)
  // ==========================================
  const sidebarEl = document.getElementById('sidebar');
  const toggleBtn = document.getElementById('sidebar-toggle');
  const mobToggle = document.getElementById('mob-sidebar-toggle');
  const overlayEl = document.getElementById('admin-sidebar-overlay');
  const mainArea = document.getElementById('main-area');
  const COLLAPSE_KEY = 'danah-admin-sidebar-collapsed';
  const MOBILE_BREAKPOINT = 1024;
  let sidebarOpen = true;
  try { sidebarOpen = localStorage.getItem(COLLAPSE_KEY) !== '1'; } catch (_) {}
  let lastFocusBeforeDrawer = null;

  function isMobileLayout() {
    return window.innerWidth < MOBILE_BREAKPOINT;
  }

  function getDrawerFocusables() {
    if (!sidebarEl) return [];
    return Array.from(sidebarEl.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter((el) => el.offsetParent !== null);
  }

  function applyDesktopSidebarState() {
    if (!sidebarEl) return;
    if (isMobileLayout()) {
      const drawerOpen = sidebarEl.classList.contains('mob-open');
      sidebarEl.classList.remove('collapsed');
      mainArea?.classList.remove('expanded');
      sidebarEl.setAttribute('data-open', drawerOpen ? 'true' : 'false');
      sidebarEl.setAttribute('aria-hidden', drawerOpen ? 'false' : 'true');
      if (!drawerOpen) {
        sidebarEl.classList.remove('mob-open');
        overlayEl?.classList.remove('is-active');
        document.body.classList.remove('admin-drawer-open');
        document.body.style.overflow = '';
      }
      if (toggleBtn) {
        toggleBtn.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
      }
      if (mobToggle) {
        mobToggle.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
      }
      return;
    }
    sidebarEl.classList.remove('mob-open');
    sidebarEl.classList.toggle('collapsed', !sidebarOpen);
    sidebarEl.setAttribute('data-open', sidebarOpen ? 'true' : 'false');
    sidebarEl.setAttribute('aria-hidden', sidebarOpen ? 'false' : 'true');
    mainArea?.classList.toggle('expanded', !sidebarOpen);
    if (overlayEl) overlayEl.classList.remove('is-active');
    if (mobToggle) mobToggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('admin-drawer-open');
    document.body.style.overflow = '';
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', sidebarOpen ? 'true' : 'false');
      toggleBtn.setAttribute('title', sidebarOpen
        ? window.danahT('admin.sidebar.collapse', 'Collapse sidebar')
        : window.danahT('admin.sidebar.expand', 'Expand sidebar'));
    }
  }

  function setMobileSidebar(open) {
    if (!sidebarEl) return;
    if (open) lastFocusBeforeDrawer = document.activeElement;
    sidebarEl.classList.remove('collapsed');
    sidebarEl.classList.toggle('mob-open', open);
    sidebarEl.setAttribute('data-open', open ? 'true' : 'false');
    sidebarEl.setAttribute('aria-hidden', open ? 'false' : 'true');
    overlayEl?.classList.toggle('is-active', open);
    mobToggle?.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle('admin-drawer-open', open);
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) {
      const focusables = getDrawerFocusables();
      if (focusables.length) setTimeout(() => focusables[0].focus(), 60);
    } else if (lastFocusBeforeDrawer && typeof lastFocusBeforeDrawer.focus === 'function') {
      try { lastFocusBeforeDrawer.focus(); } catch (_) {}
      lastFocusBeforeDrawer = null;
    }
  }

  window.closeAdminSidebar = function () {
    if (sidebarEl && sidebarEl.classList.contains('mob-open')) setMobileSidebar(false);
  };

  if (toggleBtn && sidebarEl) {
    toggleBtn.addEventListener('click', () => {
      if (isMobileLayout()) {
        setMobileSidebar(false);
        return;
      }
      sidebarOpen = !sidebarOpen;
      try { localStorage.setItem(COLLAPSE_KEY, sidebarOpen ? '0' : '1'); } catch (_) {}
      applyDesktopSidebarState();
    });
  }

  if (mobToggle && sidebarEl) {
    mobToggle.addEventListener('click', () => {
      if (!isMobileLayout()) return;
      setMobileSidebar(!sidebarEl.classList.contains('mob-open'));
    });
  }

  if (overlayEl) {
    overlayEl.addEventListener('click', () => setMobileSidebar(false));
  }

  sidebarEl?.querySelectorAll('.dash-link').forEach((link) => {
    link.addEventListener('click', () => {
      if (isMobileLayout()) setMobileSidebar(false);
    });
  });

  document.addEventListener('keydown', (e) => {
    if (!sidebarEl) return;
    const drawerOpen = sidebarEl.classList.contains('mob-open');
    if (!drawerOpen) return;
    if (e.key === 'Tab') {
      const focusables = getDrawerFocusables();
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!isMobileLayout()) {
        setMobileSidebar(false);
      }
      applyDesktopSidebarState();
    }, 120);
  });

  applyDesktopSidebarState();
});

// ==========================================
// FIREBASE SPA TELEMETRY ENGINE
// ==========================================
async function logAdminNavigation(targetUrl, pageTitle) {
    // Access the global Firebase instances initialized in firebase-init.js
    const auth = window.DanahFirebase?.auth;
    const db = window.DanahFirebase?.db;
    
    // Fail silently if not authenticated or Firebase is not ready
    if (!auth?.currentUser || !db) return;

    const user = auth.currentUser;

    const payload = {
        uid: user.uid,
        email: user.email,
        action: 'ADMIN_NAVIGATION',
        target_url: targetUrl,
        page_title: pageTitle,
        // Use client timestamp as fallback, but rely on server timestamp if available in your wrapper
        timestamp: new Date().toISOString(),
        user_agent: navigator.userAgent
    };

    try {
        // Utilizing modular SDK syntax (adjust if using compat/v8)
        import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js').then((firestore) => {
            firestore.addDoc(firestore.collection(db, 'activity_log'), payload);
        });
    } catch (error) {
        console.error('Telemetry Write Failure:', error);
    }
}

function reigniteScripts(container) {
    const scripts = container.querySelectorAll('script');
    scripts.forEach(oldScript => {
        const newScript = document.createElement('script');
        Array.from(oldScript.attributes).forEach(attr => {
            newScript.setAttribute(attr.name, attr.value);
        });
        newScript.appendChild(document.createTextNode(oldScript.innerHTML));
        oldScript.parentNode.replaceChild(newScript, oldScript);
    });
}

// ==========================================
// SPA PAGE MODULE LOADER
// ==========================================
// Each admin page declares its ES module in frontmatter, surfaced as
// data-page-script on #admin-canvas-root. After an SPA swap we import that
// module with a cache-busting query so its top-level code re-runs against the
// freshly injected DOM.
let mountedPageScript = null; // path of the module currently mounted
let pageMountToken = 0;       // guards against out-of-order mounts

function reapplyTranslations() {
    try {
        applyTranslations(document.documentElement.getAttribute('lang') || 'en');
    } catch (err) {
        console.warn('[SPA] translation re-apply skipped:', err);
    }
}

async function runPageScript(scriptPath) {
    if (!scriptPath) return null;

    const cleanPath = scriptPath.split('?')[0].trim();
    if (!cleanPath) return null;

    const token = ++pageMountToken;

    // Page modules initialise from DOMContentLoaded. During an SPA swap the
    // document is already parsed, so that event will never fire again — capture
    // those registrations for the duration of the import and flush them once
    // the module has evaluated.
    const deferredInits = [];
    const nativeAdd = document.addEventListener;
    const hadOwnAdd = Object.prototype.hasOwnProperty.call(document, 'addEventListener');

    document.addEventListener = function (type, listener, options) {
        if (type === 'DOMContentLoaded') {
            deferredInits.push(listener);
            return;
        }
        return nativeAdd.call(this, type, listener, options);
    };

    try {
        await import(/* webpackIgnore: true */ `${cleanPath}?t=${Date.now()}`);
    } catch (err) {
        console.error(`[SPA] Failed to mount page module ${cleanPath}:`, err);
        document.dispatchEvent(new CustomEvent('danah:page-mount-error', {
            detail: { path: cleanPath, error: err }
        }));
        return null;
    } finally {
        if (hadOwnAdd) document.addEventListener = nativeAdd;
        else delete document.addEventListener;
    }

    // A newer navigation already started: drop this module's stale init work.
    if (token !== pageMountToken) return null;

    deferredInits.forEach((fn) => {
        try {
            fn.call(document, new Event('DOMContentLoaded'));
        } catch (err) {
            console.error(`[SPA] Init handler failed for ${cleanPath}:`, err);
        }
    });

    mountedPageScript = cleanPath;
    document.dispatchEvent(new CustomEvent('danah:page-mounted', {
        detail: { path: cleanPath }
    }));

    return cleanPath;
}

// Preferred hook for page modules that need to run after an SPA mount.
// Runs immediately when the document is already parsed, otherwise waits.
window.danahOnPageReady = function (callback) {
    if (typeof callback !== 'function') return;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', callback, { once: true });
    } else {
        callback();
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('admin-canvas-root');
    const links = document.querySelectorAll('.dash-nav .dash-link');

    async function loadPage(url, push = true) {
        try {
            // Visual feedback during fetch
            root.style.opacity = '0.4';

            const response = await fetch(url);
            const html = await response.text();

            // Parse the incoming HTML payload
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');

            // Extract the new main content, page title and its ES module
            const incomingCanvas = doc.getElementById('admin-canvas-root');
            if (!incomingCanvas) throw new Error(`No #admin-canvas-root in ${url}`);

            const newContent = incomingCanvas.innerHTML;
            const newTitle = doc.querySelector('title')?.innerText || document.title;
            const nextPageScript = incomingCanvas.dataset.pageScript || '';

            // Let the outgoing page module detach anything it bound globally
            document.dispatchEvent(new CustomEvent('danah:page-unmount', {
                detail: { path: mountedPageScript }
            }));

            // Inject the payload and update the browser title
            root.innerHTML = newContent;
            root.dataset.pageScript = nextPageScript;
            document.title = newTitle;

            // Update the URL history state
            if (push) history.pushState({ url }, newTitle, url);

            // Update sidebar active states automatically
            links.forEach(l => { l.classList.remove('active'); l.removeAttribute('aria-current'); });
            const activeLink = Array.from(links).find(l => l.getAttribute('href') === url);
            if (activeLink) {
                activeLink.classList.add('active');
                activeLink.setAttribute('aria-current', 'page');
            }
            if (typeof window.closeAdminSidebar === 'function') window.closeAdminSidebar();

			// INJECT TELEMETRY FIRE-AND-FORGET HERE
			logAdminNavigation(url, newTitle);

            // Re-ignite inline scripts that arrived with the content
            reigniteScripts(root);

            // Keep the current UI language applied to the injected markup
            reapplyTranslations();

            // Mount the page's ES module so the new view hydrates immediately
            await runPageScript(nextPageScript);

            root.style.opacity = '1';
        } catch (error) {
            console.error('SPA Route Failure:', error);
            window.location.href = url; // Fallback to hard reload on failure
        }
    }

    // Intercept sidebar link clicks
    window.danahAdminNavigate = loadPage;
    links.forEach(link => {
        link.addEventListener('click', (e) => {
            const url = link.getAttribute('href');
            // Ignore external links, current page clicks, or modifier keys (Ctrl/Cmd+Click)
            if (link.target === '_blank' || e.ctrlKey || e.metaKey) return;
            if (url !== window.location.pathname) {
                e.preventDefault();
                loadPage(url);
            }
        });
    });

    // Handle browser Back/Forward navigation
    window.addEventListener('popstate', (e) => {
        if (e.state && e.state.url) {
            loadPage(e.state.url, false);
        }
    });
});