/* ============================================================
   DANAH TRAVEL — PRODUCTS DATA MODULE  (client, read-only)
   ------------------------------------------------------------
   Reads the `products` catalog from Firestore through the merged
   bridge (window.DanahFirebase.db). Load as a module AFTER
   firebase-init.js and before any page controller that renders
   products:

     <script type="module" src="/assets/js/firebase-init.js"></script>
     <script type="module" src="/assets/js/products.js"></script>
     <script type="module" src="{{ pageScript }}"></script>

   Writes (create/update/delete) are NOT here — those go through
   the admin module and are gated by admin custom claims + rules.
   ============================================================ */

import {
  collection, doc, getDoc, getDocs, query, where, orderBy, limit
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const COL = "products";

function db() {
  const f = window.DanahFirebase;
  if (!f || !f.db) {
    throw new Error("Firebase bridge not ready — load /assets/js/firebase-init.js first.");
  }
  return f.db;
}

function currentLang() {
  return document.documentElement.getAttribute("lang") === "ar" ? "ar" : "en";
}

/* Pick the active-language string from an { en, ar } field. */
function t(field, lang = currentLang()) {
  if (field == null) return "";
  if (typeof field === "string") return field;
  return field[lang] || field.en || field.ar || "";
}

/* Format a { amount, currency } price for the active locale. */
function formatPrice(price, lang = currentLang()) {
  if (!price || typeof price.amount !== "number") return "";
  const locale = lang === "ar" ? "ar-SA" : "en-US";
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: price.currency || "SAR",
      maximumFractionDigits: 0
    }).format(price.amount);
  } catch (_) {
    return `${price.currency || "SAR"} ${price.amount.toLocaleString()}`;
  }
}

/* List active products. Options: { type, featured, max }.
   NOTE: type/featured + orderBy require a composite index — see
   schema_product.json _meta.indexesNeeded and add them to
   firestore.indexes.json before deploying. */
async function list({ type = null, featured = null, max = 24 } = {}) {
  const clauses = [where("status", "==", "active")];
  if (type) clauses.push(where("type", "==", type));
  if (featured !== null) clauses.push(where("featured", "==", featured));
  const q = query(
    collection(db(), COL),
    ...clauses,
    orderBy("sortWeight", "asc"),
    limit(max)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function getById(id) {
  const snap = await getDoc(doc(db(), COL, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

async function getBySlug(slug) {
  const snap = await getDocs(
    query(collection(db(), COL), where("slug", "==", slug), limit(1))
  );
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

/* Global bridge for non-module page controllers + module export. */
window.DanahProducts = { list, getById, getBySlug, formatPrice, t, currentLang };
export { list, getById, getBySlug, formatPrice, t };