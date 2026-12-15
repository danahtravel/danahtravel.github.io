import {
  collection, getDocs, addDoc, updateDoc, doc, deleteDoc,
  serverTimestamp, query, where
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

let db;
let editingId = null;

function T(key, fallback) {
  if (typeof window.danahT === "function") return window.danahT(key, fallback);
  return fallback !== undefined ? fallback : key;
}

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function normalizeCategory(raw, fallback) {
  const s = String(raw || "").toLowerCase();
  if (s.includes("flight")) return "flight";
  if (s.includes("hotel")) return "hotel";
  if (s.includes("umrah")) return "umrah";
  if (s.includes("offer") || s.includes("deal")) return "offer";
  if (s.includes("package")) return "package";
  return fallback || "flight";
}

function initPackagesAdmin() {
  const tbody = document.getElementById("inventory-tbody");
  if (!tbody) return; // not the inventory page

  db = window.DanahFirebase?.db;
  if (!db) return;

  const form = document.getElementById("inventory-form");
  const formCard = document.getElementById("inventory-form-card");
  const addBtn = document.getElementById("btn-add-inventory");
  const cancelBtn = document.getElementById("btn-cancel-inventory");
  const editIdInput = document.getElementById("inv-edit-id");
  const searchInput = document.getElementById("inventory-search");
  let inventoryCache = [];

  function renderInventory() {
    if (!inventoryCache.length) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5">${esc(T("admin.inventory.empty", "No inventory items found."))}</td></tr>`;
      return;
    }

    const term = (searchInput?.value || "").trim().toLowerCase();
    const rows = inventoryCache.filter((item) => {
      if (!term) return true;
      const haystack = [
        item.id, item.title, item.titleAr, item.title_ar, item.destination,
        item.airline, item.airlineCode, item.flightNumber, item.category, item.type,
        item.route?.origin, item.route?.destination,
        item.carrier?.airline, item.carrier?.flightNumber
      ].filter(Boolean).join(" ").toLowerCase();
      return haystack.includes(term);
    });

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5">${esc(T("admin.inventory.noMatch", "No inventory items match your search."))}</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((item) => {
      const origin = item.route?.origin || item.origin || "?";
      const dest = item.route?.destination || item.destinationCode || "?";
      const route = `${origin} → ${dest}`;
      const title = item.title || item.titleAr || route;
      const airline = item.carrier?.airline || item.airline || "—";
      const flight = item.carrier?.flightNumber || item.flightNumber || "—";
      const status = item.status || "inactive";
      const total = item.pricing?.total_SAR ?? item.pricing?.baseFare_SAR ?? "—";
      const kind = item.category || item.type || "flight";

      return `
        <tr>
          <td style="font-family:monospace;font-size:0.8rem;">${esc(item.id.slice(0, 8))}</td>
          <td><span class="status-badge ${status === "active" ? "good" : "warn"}">${esc(kind)}</span></td>
          <td>
            <div style="font-weight:600;">${esc(title)}</div>
            <div style="font-size:.74rem;color:var(--text-muted);">${esc(route)}</div>
          </td>
          <td>${esc(airline)}</td>
          <td>${esc(flight)}</td>
          <td><span class="status-badge ${status === "active" ? "good" : "warn"}">${esc(status)}</span></td>
          <td>SAR ${esc(total)}</td>
          <td class="row-actions">
            <button class="ra-btn view btn-edit-inv" data-id="${esc(item.id)}" title="${esc(T("admin.action.edit", "Edit"))}"><i class="fas fa-pen"></i></button>
            <button class="ra-btn delete btn-del-inv" data-id="${esc(item.id)}" title="${esc(T("admin.action.delete", "Delete"))}"><i class="fas fa-trash"></i></button>
          </td>
        </tr>`;
    }).join("");

    bindInventoryActions();
  }

  async function loadInventory() {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-5">${esc(T("admin.inventory.loading", "Loading..."))}</td></tr>`;
    try {
      const snap = await getDocs(collection(db, "inventory"));
      inventoryCache = [];
      snap.forEach((d) => inventoryCache.push({ id: d.id, ...d.data() }));
      renderInventory();
    } catch (err) {
      console.error("Inventory load failed:", err);
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-danger">${esc(T("admin.inventory.loadError", "Failed to load."))}</td></tr>`;
    }
  }

  if (searchInput) {
    searchInput.addEventListener("input", renderInventory);
  }

  function fillForm(d) {
    document.getElementById("inv-title").value = d.title || "";
    document.getElementById("inv-title-ar").value = d.titleAr || d.title_ar || "";
    document.getElementById("inv-type").value = d.type || "flight";
    document.getElementById("inv-category").value = normalizeCategory(d.category || d.type, d.type === "package" ? "package" : "flight");
    document.getElementById("inv-status").value = d.status || "active";
    document.getElementById("inv-airline").value = d.carrier?.airline || d.airline || "";
    document.getElementById("inv-airline-code").value = d.airlineCode || d.carrier?.code || "";
    document.getElementById("inv-flight").value = d.carrier?.flightNumber || d.flightNumber || "";
    document.getElementById("inv-origin").value = d.route?.origin || d.origin || "";
    document.getElementById("inv-destination").value = d.route?.destination || d.destinationCode || "";
    document.getElementById("inv-destination-name").value = d.destination || "";
    document.getElementById("inv-duration").value = d.duration || "";
    document.getElementById("inv-departure").value = d.schedule?.departure || "";
    document.getElementById("inv-arrival").value = d.schedule?.arrival || "";
    document.getElementById("inv-basefare").value = d.pricing?.baseFare_SAR ?? "";
    document.getElementById("inv-tax").value = d.pricing?.tax_SAR ?? "";
    document.getElementById("inv-total").value = d.pricing?.total_SAR ?? "";
    document.getElementById("inv-image").value = d.image || d.media?.thumbnail || "";
    document.getElementById("inv-logo").value = d.airlineLogo || d.carrier?.logo || d.logo || "";
    document.getElementById("inv-featured").checked = !!d.featured;
  }

  function bindInventoryActions() {
    document.querySelectorAll(".btn-edit-inv").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        const id = e.currentTarget.dataset.id;
        try {
          const snap = await getDocs(query(collection(db, "inventory"), where("__name__", "==", id)));
          if (snap.empty) return;
          const d = snap.docs[0].data();
          editingId = id;
          if (editIdInput) editIdInput.value = id;
          fillForm(d);
          const titleEl = document.getElementById("form-title");
          if (titleEl) titleEl.textContent = T("admin.inventory.editFormTitle", "Edit Inventory Item");
          if (formCard) formCard.style.display = "block";
          if (formCard) formCard.scrollIntoView({ behavior: "smooth" });
        } catch (err) {
          console.error("Inventory item fetch failed:", err);
        }
      });
    });

    document.querySelectorAll(".btn-del-inv").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        if (!confirm("Delete this item?")) return;
        await deleteDoc(doc(db, "inventory", e.currentTarget.dataset.id));
        loadInventory();
      });
    });
  }

  if (addBtn && form && formCard) {
    addBtn.addEventListener("click", () => {
      editingId = null;
      form.reset();
      if (editIdInput) editIdInput.value = "";
      document.getElementById("inv-status").value = "active";
      document.getElementById("inv-category").value = "flight";
      document.getElementById("inv-type").value = "flight";
      const titleEl = document.getElementById("form-title");
      if (titleEl) titleEl.textContent = T("admin.inventory.formTitle", "Add Inventory Item");
      formCard.style.display = "block";
      formCard.scrollIntoView({ behavior: "smooth" });
    });
  }

  if (cancelBtn && formCard) {
    cancelBtn.addEventListener("click", () => {
      formCard.style.display = "none";
    });
  }

  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const type = document.getElementById("inv-type").value || "flight";
      const category = document.getElementById("inv-category").value || type;
      const status = document.getElementById("inv-status").value || "active";
      const airline = document.getElementById("inv-airline").value.trim();
      const airlineCode = document.getElementById("inv-airline-code").value.trim().toUpperCase();
      const flightNumber = document.getElementById("inv-flight").value.trim();
      const origin = document.getElementById("inv-origin").value.trim().toUpperCase();
      const destinationCode = document.getElementById("inv-destination").value.trim().toUpperCase();
      const destinationName = document.getElementById("inv-destination-name").value.trim()
        || destinationNameFallback(destinationCode)
        || destinationCode;
      const duration = document.getElementById("inv-duration").value.trim();
      const departure = document.getElementById("inv-departure").value.trim();
      const arrival = document.getElementById("inv-arrival").value.trim();
      const image = document.getElementById("inv-image").value.trim();
      const airlineLogo = document.getElementById("inv-logo").value.trim();
      const featured = !!document.getElementById("inv-featured").checked;

      const baseFare = round2(document.getElementById("inv-basefare").value);
      const rawTax = document.getElementById("inv-tax").value;
      const rawTotal = document.getElementById("inv-total").value;
      const tax = rawTax === "" ? round2(baseFare * 0.15) : round2(rawTax);
      const total = rawTotal === "" ? round2(baseFare + tax) : round2(rawTotal);

      const routeLabel = `${origin || "?"} → ${destinationCode || "?"}`;
      const title = document.getElementById("inv-title").value.trim()
        || `${routeLabel}${airline ? " — " + airline : ""}`;
      const titleAr = document.getElementById("inv-title-ar").value.trim() || title;

      const data = {
        title,
        titleAr,
        type,
        category,
        status,
        featured,
        destination: destinationName,
        duration,
        image,
        airlineCode,
        airlineLogo,
        airline,
        flightNumber,
        route: { origin, destination: destinationCode },
        schedule: { departure, arrival },
        carrier: {
          airline,
          flightNumber,
          code: airlineCode,
          logo: airlineLogo
        },
        pricing: {
          baseFare_SAR: baseFare,
          tax_SAR: tax,
          total_SAR: total
        },
        media: { thumbnail: image, gallery: [] },
        updatedAt: serverTimestamp()
      };

      try {
        if (editingId) {
          await updateDoc(doc(db, "inventory", editingId), data);
        } else {
          await addDoc(collection(db, "inventory"), { ...data, createdAt: serverTimestamp() });
        }
        if (formCard) formCard.style.display = "none";
        loadInventory();
      } catch (err) {
        console.error("Inventory save failed:", err);
        window.showToast?.("error", T("admin.inventory.saveFailed", "Save Failed"), T("admin.inventory.saveFailedMsg", "Could not save inventory item."));
      }
    });
  }

  window.__danahReloadInventory = loadInventory;
  loadInventory();
}

function destinationNameFallback(code) {
  const map = {
    DXB: "Dubai, UAE", JED: "Jeddah, Saudi Arabia", CAI: "Cairo, Egypt",
    IST: "Istanbul, Turkey", DOH: "Doha, Qatar", LHR: "London, UK",
    KUL: "Kuala Lumpur, Malaysia", RUH: "Riyadh, Saudi Arabia"
  };
  return map[code] || "";
}

if (typeof window.danahOnPageReady === "function") {
  window.danahOnPageReady(initPackagesAdmin);
} else if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initPackagesAdmin, { once: true });
} else {
  initPackagesAdmin();
}

document.addEventListener("danah-lang-change", () => {
  if (typeof window.__danahReloadInventory === "function" && document.getElementById("inventory-tbody")) {
    window.__danahReloadInventory();
  }
});
