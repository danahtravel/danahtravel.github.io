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

function normalizeCategory(raw) {
  const s = String(raw || "package").toLowerCase();
  if (s.includes("flight")) return "flight";
  if (s.includes("hotel")) return "hotel";
  if (s.includes("umrah")) return "umrah";
  if (s.includes("offer") || s.includes("deal")) return "offer";
  return "package";
}

function initProductRoomAdmin() {
  const tbody = document.getElementById("products-tbody");
  if (!tbody) return; // not the product room admin page

  db = window.DanahFirebase?.db;
  if (!db) {
    window.addEventListener("admin-auth-ready", initProductRoomAdmin, { once: true });
    return;
  }

  const form = document.getElementById("product-form");
  const formCard = document.getElementById("product-form-card");
  const addBtn = document.getElementById("btn-add-product");
  const cancelBtn = document.getElementById("btn-cancel-product");
  const editIdInput = document.getElementById("prod-edit-id");

  async function loadProducts() {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-5">${esc(T("admin.products.loading", "Loading..."))}</td></tr>`;
    try {
      const snap = await getDocs(collection(db, "products"));
      const docs = [];
      snap.forEach((d) => docs.push({ id: d.id, ...d.data() }));

      if (!docs.length) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-5">${esc(T("admin.products.empty", "No products found in the product room."))}</td></tr>`;
        return;
      }

      tbody.innerHTML = docs.map((p) => {
        const pricing = p.pricing || {};
        const total = pricing.total_SAR ?? p.total ?? 0;
        const imageUrl = p.image || p.media?.thumbnail || "";
        const title = p.title || p.titleAr || "—";

        return `
          <tr>
            <td>
              <div style="display:flex; align-items:center; gap:10px;">
                ${imageUrl
                  ? `<img src="${esc(imageUrl)}" style="width:40px; height:40px; object-fit:cover; border-radius:6px;" alt="">`
                  : `<div style="width:40px; height:40px; background:#e2e8f0; border-radius:6px; display:flex; align-items:center; justify-content:center;"><i class="fas fa-image text-muted"></i></div>`}
                <div>
                  <div style="font-weight:600;">${esc(title)}</div>
                  <div style="font-size:.72rem;color:var(--text-muted);">${esc(normalizeCategory(p.category || p.type))}${p.featured ? " · ★" : ""}</div>
                </div>
              </div>
            </td>
            <td>${esc(p.airline || p.carrier?.airline || "—")}</td>
            <td><code>${esc(p.flight || p.carrier?.flightNumber || "—")}</code></td>
            <td>${esc(p.date || p.availability?.startDate || p.duration || "—")}</td>
            <td style="font-weight:600; color:var(--blue);">SAR ${esc(total)}</td>
            <td class="row-actions">
              <button class="ra-btn view btn-edit-prod" data-id="${esc(p.id)}"><i class="fas fa-pen"></i></button>
              <button class="ra-btn delete btn-del-prod" data-id="${esc(p.id)}"><i class="fas fa-trash"></i></button>
            </td>
          </tr>`;
      }).join("");

      bindProductActions();
    } catch (err) {
      console.error("Error loading products:", err);
      tbody.innerHTML = '<tr><td colspan="6" class="text-center text-danger py-5">Failed to load product catalog.</td></tr>';
    }
  }

  function fillForm(d) {
    document.getElementById("prod-title").value = d.title || "";
    document.getElementById("prod-title-ar").value = d.titleAr || d.title_ar || "";
    document.getElementById("prod-tagline").value = d.tagline || "";
    document.getElementById("prod-category").value = normalizeCategory(d.category || d.type);
    document.getElementById("prod-status").value = d.status || "active";
    document.getElementById("prod-destination").value = d.destination || d.location?.country || "";
    document.getElementById("prod-duration").value = d.duration || "";
    document.getElementById("prod-airline").value = d.airline || d.carrier?.airline || "";
    document.getElementById("prod-airline-code").value = d.airlineCode || d.carrier?.code || "";
    document.getElementById("prod-flight").value = d.flight || d.carrier?.flightNumber || "";
    document.getElementById("prod-date").value = d.date || d.availability?.startDate || "";
    document.getElementById("prod-image").value = d.image || d.media?.thumbnail || "";
    document.getElementById("prod-airline-logo").value = d.airlineLogo || d.carrier?.logo || "";
    document.getElementById("prod-base").value = d.pricing?.baseFare_SAR ?? d.pricing?.base_SAR ?? d.base ?? "";
    document.getElementById("prod-tax").value = d.pricing?.tax_SAR ?? d.tax ?? "";
    document.getElementById("prod-total").value = d.pricing?.total_SAR ?? d.total ?? "";
    document.getElementById("prod-features").value = (d.amenities || d.features || []).map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") return item.en || item.ar || "";
      return "";
    }).filter(Boolean).join(", ");
    document.getElementById("prod-featured").checked = !!d.featured;
  }

  function bindProductActions() {
    document.querySelectorAll(".btn-edit-prod").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        const id = e.currentTarget.dataset.id;
        try {
          const snap = await getDocs(query(collection(db, "products"), where("__name__", "==", id)));
          if (snap.empty) return;
          const d = snap.docs[0].data();
          editingId = id;
          if (editIdInput) editIdInput.value = id;
          fillForm(d);
          const titleEl = document.getElementById("prod-form-title");
          if (titleEl) titleEl.textContent = T("admin.products.editFormTitle", "Edit Product");
          if (formCard) {
            formCard.style.display = "block";
            formCard.scrollIntoView({ behavior: "smooth" });
          }
        } catch (err) {
          console.error("Error fetching product for edit:", err);
          window.showToast?.("error", T("admin.products.retrieveFailed", "Error"), T("admin.products.retrieveFailedMsg", "Could not retrieve product record."));
        }
      });
    });

    document.querySelectorAll(".btn-del-prod").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        if (!confirm(T("admin.products.confirmDelete", "Are you sure you want to delete this product?"))) return;
        try {
          await deleteDoc(doc(db, "products", e.currentTarget.dataset.id));
          window.showToast?.("success", T("admin.products.deletedTitle", "Product Deleted"), T("admin.products.deletedMsg", "Record purged from Firestore."));
          loadProducts();
        } catch (err) {
          console.error("Error deleting product:", err);
          window.showToast?.("error", T("admin.products.deleteFailed", "Deletion Failed"), T("admin.products.deleteFailedMsg", "Could not delete product."));
        }
      });
    });
  }

  if (addBtn && form && formCard) {
    addBtn.addEventListener("click", () => {
      editingId = null;
      form.reset();
      if (editIdInput) editIdInput.value = "";
      document.getElementById("prod-category").value = "package";
      document.getElementById("prod-status").value = "active";
      const titleEl = document.getElementById("prod-form-title");
      if (titleEl) titleEl.textContent = T("admin.products.formTitle", "Add Product");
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

      const title = document.getElementById("prod-title").value.trim();
      const titleAr = document.getElementById("prod-title-ar").value.trim() || title;
      const tagline = document.getElementById("prod-tagline").value.trim();
      const category = document.getElementById("prod-category").value || "package";
      const status = document.getElementById("prod-status").value || "active";
      const featured = !!document.getElementById("prod-featured").checked;
      const destination = document.getElementById("prod-destination").value.trim();
      const duration = document.getElementById("prod-duration").value.trim();
      const airline = document.getElementById("prod-airline").value.trim();
      const airlineCode = document.getElementById("prod-airline-code").value.trim().toUpperCase();
      const flight = document.getElementById("prod-flight").value.trim();
      const date = document.getElementById("prod-date").value.trim();
      const image = document.getElementById("prod-image").value.trim();
      const airlineLogo = document.getElementById("prod-airline-logo").value.trim();

      const baseFare = round2(document.getElementById("prod-base").value);
      const rawTax = document.getElementById("prod-tax").value;
      const rawTotal = document.getElementById("prod-total").value;
      const tax = rawTax === "" ? round2(baseFare * 0.15) : round2(rawTax);
      const total = rawTotal === "" ? round2(baseFare + tax) : round2(rawTotal);

      const featuresInput = document.getElementById("prod-features").value;
      const amenities = featuresInput ? featuresInput.split(",").map((s) => s.trim()).filter(Boolean) : [];

      const payload = {
        title,
        titleAr,
        tagline,
        type: category,
        category,
        status,
        featured,
        destination,
        duration,
        airline,
        airlineCode,
        airlineLogo,
        flight,
        date,
        image,
        media: { thumbnail: image, gallery: [] },
        amenities,
        features: amenities,
        carrier: {
          airline,
          flightNumber: flight,
          code: airlineCode,
          logo: airlineLogo
        },
        pricing: {
          baseFare_SAR: baseFare,
          tax_SAR: tax,
          total_SAR: total
        },
        updatedAt: serverTimestamp()
      };

      try {
        if (editingId) {
          await updateDoc(doc(db, "products", editingId), payload);
          window.showToast?.("success", T("admin.products.updatedTitle", "Product Updated"), T("admin.products.updatedMsg", "Successfully modified product configuration."));
        } else {
          await addDoc(collection(db, "products"), { ...payload, createdAt: serverTimestamp() });
          window.showToast?.("success", T("admin.products.createdTitle", "Product Created"), T("admin.products.createdMsg", "New product added to catalog successfully."));
        }
        if (formCard) formCard.style.display = "none";
        loadProducts();
      } catch (err) {
        console.error("Error saving product:", err);
        window.showToast?.("error", T("admin.common.operationFailed", "Operation Failed"), T("admin.products.saveFailedMsg", "Could not save product data to Firestore."));
      }
    });
  }

  window.__danahReloadProducts = loadProducts;
  loadProducts();
}

if (typeof window.danahOnPageReady === "function") {
  window.danahOnPageReady(initProductRoomAdmin);
} else if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initProductRoomAdmin, { once: true });
} else {
  initProductRoomAdmin();
}

document.addEventListener("danah-lang-change", () => {
  if (typeof window.__danahReloadProducts === "function" && document.getElementById("products-tbody")) {
    window.__danahReloadProducts();
  }
});
