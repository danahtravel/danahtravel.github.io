import { 
  collection, getDocs, addDoc, updateDoc, doc, deleteDoc, serverTimestamp, query, where, orderBy
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const db = window.DanahFirebase.db;
let editingId = null;
let editingSource = null;

// ----- Load all packages from both collections -----
async function loadPackages(filter = 'all') {
  const tbody = document.getElementById('packages-tbody');
  if (!tbody) return;

  let items = [];

  // Fetch Inventory Collection
  if (filter === 'all' || filter === 'inventory') {
    try {
      const invSnap = await getDocs(query(collection(db, "inventory"), orderBy("createdAt", "desc")));
      invSnap.forEach(doc => {
        const d = doc.data();
        items.push({
          id: doc.id,
          source: 'inventory',
          title: d.title || `${d.route?.origin || '?'} → ${d.route?.destination || '?'}`,
          airline: d.carrier?.airline || d.airline || '—',
          flight: d.carrier?.flightNumber || d.flightNumber || '—',
          origin: d.route?.origin || '',
          destination: d.destination || d.route?.destination || '',
          total: d.pricing?.total_SAR ?? d.total ?? '—',
          image: d.image || d.media?.thumbnail || d.carrier?.logo || d.logo || '',
          features: '',
          base: d.pricing?.baseFare_SAR ?? d.pricing?.base_SAR ?? d.base ?? '',
          tax: d.pricing?.tax_SAR ?? d.tax ?? '',
          status: d.status || 'active',
          type: d.category || d.type || 'flight'
        });
      });
    } catch (invErr) {
      console.warn("Firestore [inventory] query failed:", invErr.message);
    }
  }

  // Fetch Products Collection
  if (filter === 'all' || filter === 'products') {
    try {
      const prodSnap = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc")));
      prodSnap.forEach(doc => {
        const d = doc.data();
        items.push({
          id: doc.id,
          source: 'products',
          title: d.title || d.tagline || '—',
          airline: d.airline || d.carrier?.airline || '—',
          flight: d.flight || d.carrier?.flightNumber || '—',
          origin: '',
          destination: d.destination || d.location?.country || '',
          total: d.pricing?.total_SAR ?? d.total ?? '—',
          image: d.image || d.media?.thumbnail || '',
          features: (d.amenities || d.features || []).map(item => typeof item === 'string' ? item : (item && (item.en || item.ar)) || '').filter(Boolean).join(', '),
          base: d.pricing?.baseFare_SAR ?? d.pricing?.base_SAR ?? d.base ?? '',
          tax: d.pricing?.tax_SAR ?? d.tax ?? '',
          status: d.status || 'active',
          type: d.category || d.type || 'package'
        });
      });
    } catch (prodErr) {
      console.warn("Firestore [products] query failed:", prodErr.message);
    }
  }

  // Filter Search Term
  const searchTerm = document.getElementById('package-search')?.value.toLowerCase() || '';
  if (searchTerm) {
    items = items.filter(i => 
      (i.title + i.airline + i.flight + i.origin + i.destination).toLowerCase().includes(searchTerm)
    );
  }

  // Render Table State
  if (items.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center py-5">No packages found or permission denied on collections. Check console.</td></tr>';
    return;
  }

  tbody.innerHTML = items.map(item => `
    <tr>
      <td><span class="status-badge ${item.source === 'inventory' ? 'blue' : 'purple'}">${item.source}</span></td>
      <td>${item.title}</td>
      <td>${item.airline}</td>
      <td>${item.flight}</td>
      <td>${item.origin || '—'}</td>
      <td>${item.destination || '—'}</td>
      <td>${item.total}</td>
      <td class="row-actions">
        <button class="ra-btn view btn-edit-pkg" data-id="${item.id}" data-source="${item.source}"><i class="fas fa-pen"></i></button>
        <button class="ra-btn delete btn-del-pkg" data-id="${item.id}" data-source="${item.source}"><i class="fas fa-trash"></i></button>
      </td>
    </tr>
  `).join('');

  bindActions();
}

function bindActions() {
  document.querySelectorAll('.btn-edit-pkg').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const source = btn.dataset.source;
      let docSnap;
      if (source === 'inventory') {
        docSnap = await getDocs(query(collection(db, "inventory"), where("__name__", "==", id)));
        if (!docSnap.empty) {
          const d = docSnap.docs[0].data();
          document.getElementById('pkg-title').value = `${d.route?.origin || ''} → ${d.route?.destination || ''}`;
          document.getElementById('pkg-airline').value = d.carrier?.airline || d.airline || '';
          document.getElementById('pkg-flight').value = d.carrier?.flightNumber || d.flightNumber || '';
          document.getElementById('pkg-origin').value = d.route?.origin || '';
          document.getElementById('pkg-destination').value = d.route?.destination || '';
          document.getElementById('pkg-base').value = d.pricing?.baseFare_SAR || '';
          document.getElementById('pkg-tax').value = d.pricing?.tax_SAR || '';
          document.getElementById('pkg-total').value = d.pricing?.total_SAR || '';
          document.getElementById('pkg-image').value = d.carrier?.logo || d.logo || '';
          editingId = id;
          editingSource = 'inventory';
        }
      } else {
        docSnap = await getDocs(query(collection(db, "products"), where("__name__", "==", id)));
        if (!docSnap.empty) {
          const d = docSnap.docs[0].data();
          document.getElementById('pkg-title').value = d.title || '';
          document.getElementById('pkg-airline').value = d.airline || '';
          document.getElementById('pkg-flight').value = d.flight || '';
          document.getElementById('pkg-origin').value = '';
          document.getElementById('pkg-destination').value = '';
          document.getElementById('pkg-base').value = d.base || '';
          document.getElementById('pkg-tax').value = d.tax || '';
          document.getElementById('pkg-total').value = d.total || '';
          document.getElementById('pkg-image').value = d.image || '';
          document.getElementById('pkg-features').value = (d.features || []).join(', ');
          editingId = id;
          editingSource = 'products';
        }
      }
      document.getElementById('pkg-edit-id').value = editingId;
      document.getElementById('pkg-source').value = editingSource;
      document.getElementById('form-title').textContent = 'Edit Package';
      document.getElementById('package-form-card').style.display = 'block';
    });
  });

  document.querySelectorAll('.btn-del-pkg').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this package?')) return;
      const id = btn.dataset.id;
      const source = btn.dataset.source;
      await deleteDoc(doc(db, source === 'inventory' ? 'inventory' : 'products', id));
      loadPackages(document.getElementById('source-filter').value);
    });
  });
}

// ----- Form handling -----
document.getElementById('btn-add-package').addEventListener('click', () => {
  editingId = null;
  editingSource = null;
  document.getElementById('package-form').reset();
  document.getElementById('pkg-edit-id').value = '';
  document.getElementById('pkg-source').value = '';
  document.getElementById('form-title').textContent = 'Add Package';
  document.getElementById('package-form-card').style.display = 'block';
});

document.getElementById('btn-cancel-package').addEventListener('click', () => {
  document.getElementById('package-form-card').style.display = 'none';
});

document.getElementById('package-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('pkg-title').value;
  const airline = document.getElementById('pkg-airline').value;
  const flight = document.getElementById('pkg-flight').value;
  const origin = document.getElementById('pkg-origin').value;
  const destination = document.getElementById('pkg-destination').value;
  const base = document.getElementById('pkg-base').value;
  const tax = document.getElementById('pkg-tax').value;
  const total = document.getElementById('pkg-total').value;
  const image = document.getElementById('pkg-image').value;
  const features = document.getElementById('pkg-features').value;

  const source = editingSource || 'products'; // default to products if adding new

  const baseNum = Number(base) || 0;
  const taxNum = Number(tax) || Math.round(baseNum * 15) / 100;
  const totalNum = Number(total) || Math.round((baseNum + taxNum) * 100) / 100;
  const codeMatch = String(flight || '').trim().match(/^([A-Za-z0-9]{2})/);
  const airlineCode = codeMatch ? codeMatch[1].toUpperCase() : '';
  const featureList = features ? features.split(',').map(s => s.trim()).filter(Boolean) : [];

  const commonData = {
    title,
    airline,
    airlineCode,
    flight,
    total: totalNum,
    image,
    media: { thumbnail: image, gallery: [] },
    updatedAt: serverTimestamp()
  };

  if (source === 'inventory') {
    const data = {
      ...commonData,
      titleAr: title,
      type: 'package',
      category: 'package',
      status: 'active',
      featured: false,
      destination,
      duration: '',
      airlineLogo: image,
      route: { origin, destination },
      pricing: { baseFare_SAR: baseNum, tax_SAR: taxNum, total_SAR: totalNum },
      carrier: { airline, flightNumber: flight, code: airlineCode, logo: image }
    };
    if (editingId) {
      await updateDoc(doc(db, "inventory", editingId), data);
    } else {
      await addDoc(collection(db, "inventory"), { ...data, createdAt: serverTimestamp() });
    }
  } else {
    const data = {
      ...commonData,
      type: "package", // Crucial for the public storefront query filter
      category: "package",
      status: "active",
      featured: false,
      destination,
      duration: '',
      airlineLogo: '',
      titleAr: title,
      tagline: title,
      description: features, // Map features to description for the UI card body
      pricing: {
        baseFare_SAR: baseNum,
        tax_SAR: taxNum,
        total_SAR: totalNum
      },
      features: featureList,
      amenities: featureList
    };
    if (editingId) {
      await updateDoc(doc(db, "products", editingId), data);
    } else {
      await addDoc(collection(db, "products"), { ...data, createdAt: serverTimestamp() });
    }
  }

  document.getElementById('package-form-card').style.display = 'none';
  loadPackages(document.getElementById('source-filter').value);
});

// ----- Search & Filter -----
document.getElementById('package-search').addEventListener('input', () => {
  loadPackages(document.getElementById('source-filter').value);
});

document.getElementById('source-filter').addEventListener('change', (e) => {
  loadPackages(e.target.value);
});

// ----- Initial load -----
loadPackages('all');