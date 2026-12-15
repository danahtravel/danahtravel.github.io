import { getFirestore, collection, query, orderBy, getDocs, doc, updateDoc, addDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

(function () {
    'use strict';

    let db;

    // Wait for the Guard to verify the Admin JWT
    window.addEventListener('admin-auth-ready', () => {
        db = window.DanahFirebase ? window.DanahFirebase.db : null;
        if (!db) {
            console.error("[Inventory Error] DanahFirebase DB not initialized.");
            return;
        }
        fetchInventory();
        bindAddInventoryAction();
    });

    function bindAddInventoryAction() {
        const addBtn = document.querySelector('[data-bs-target="#addInventoryModal"]');
        if (!addBtn || document.getElementById('addInventoryModal')) return;
        addBtn.removeAttribute('data-bs-toggle');
        addBtn.removeAttribute('data-bs-target');
        addBtn.addEventListener('click', async () => {
            const origin = (prompt('Origin IATA code (e.g. RUH):', 'RUH') || '').trim().toUpperCase();
            if (!origin) return;
            const dest = (prompt('Destination IATA code (e.g. DXB):', 'DXB') || '').trim().toUpperCase();
            if (!dest) return;
            const airline = (prompt('Airline name:', 'Saudia') || '').trim();
            const flightNumber = (prompt('Flight number:', 'SV 1234') || '').trim();
            const baseFare = parseFloat(prompt('Base fare (SAR):', '850')) || 0;
            const tax = Math.round(baseFare * 15) / 100;
            const total = Math.round((baseFare + tax) * 100) / 100;
            if (!baseFare) return;
            const code = (flightNumber.match(/^([A-Za-z0-9]{2})/) || [])[1] || airline.slice(0, 2);
            try {
                await addDoc(collection(db, 'inventory'), {
                    title: `${origin} → ${dest}${airline ? ' — ' + airline : ''}`,
                    titleAr: `${origin} → ${dest}${airline ? ' — ' + airline : ''}`,
                    type: 'flight',
                    category: 'flight',
                    status: 'active',
                    featured: false,
                    destination: dest,
                    duration: '',
                    airline,
                    airlineCode: String(code).toUpperCase(),
                    airlineLogo: '',
                    flightNumber,
                    route: { origin, destination: dest },
                    carrier: { airline, flightNumber, code: String(code).toUpperCase(), logo: '' },
                    pricing: { baseFare_SAR: baseFare, tax_SAR: tax, total_SAR: total },
                    createdAt: serverTimestamp()
                });
                fetchInventory();
            } catch (err) {
                console.error('Inventory create failed:', err);
                alert('Could not create the inventory item.');
            }
        });
    }

    async function updateInventoryItem(id, baseFare, status) {
        const tax = Math.round(baseFare * 15) / 100;
        const total = Math.round((baseFare + tax) * 100) / 100;
        await updateDoc(doc(db, 'inventory', id), {
            status,
            'pricing.baseFare_SAR': baseFare,
            'pricing.tax_SAR': tax,
            'pricing.total_SAR': total,
            updatedAt: serverTimestamp()
        });
        fetchInventory();
    }

    /**
     * THE VERIFICATION FUNCTION
     * If you structured your Firebase document correctly, it will appear here.
     */
    async function fetchInventory() {
        const tableBody = document.getElementById('inventory-table-body');
        
        try {
            // Query the exact collection you just created
            const q = query(collection(db, 'inventory'));
            const snapshot = await getDocs(q);

            if (snapshot.empty) {
                tableBody.innerHTML = `<tr><td colspan="7" class="text-center p-4 text-danger fw-bold">Database Empty. Manual document creation failed.</td></tr>`;
                return;
            }

            let rows = '';

            snapshot.forEach(doc => {
                const data = doc.data();
                
                // Format the nested map data
                const flightNo = data.carrier?.flightNumber || 'N/A';
                const origin = data.route?.origin || data.location?.country || 'UNK';
                const dest = data.route?.destination || (data.location?.cities ? data.location.cities[0] : 'UNK');
				const price = Number(data.pricing?.baseFare_SAR || data.pricing?.base_SAR) || 0;
				const seats = Number(data.inventory?.seatsAvailable || data.availability?.stock) || 0;
				const totalSeats = Number(data.inventory?.totalSeats || 50) || 1;
				
				let depTime = 'N/A';
				const rawDate = data.schedule?.departure || data.availability?.startDate;
				if (rawDate) {
					const dateObj = new Date(rawDate);
					depTime = !isNaN(dateObj) ? dateObj.toLocaleDateString('en-SA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : rawDate;
				}

                const statusBadge = data.status === 'active' 
                    ? `<span class="badge bg-success">Active</span>` 
                    : `<span class="badge bg-secondary">Inactive</span>`;

                rows += `
                    <tr>
                        <td class="fw-bold text-blue">${doc.id}</td>
                        <td>
                            <div class="d-flex align-items-center gap-2">
                                <span class="fw-bold">${origin}</span> 
                                <i class="fas fa-plane text-muted" style="font-size: 0.8rem;"></i> 
                                <span class="fw-bold">${dest}</span>
                            </div>
                            <span class="small text-muted">${data.carrier?.airline || ''} (${flightNo})</span>
                        </td>
                        <td class="small fw-semibold">${depTime}</td>
                        <td class="fw-bold" style="font-family: monospace;">SAR ${price}</td>
                        <td>
                            <div class="progress" style="height: 6px; width: 60px; margin-bottom: 4px;">
                                <div class="progress-bar bg-primary" style="width: ${(seats / (data.inventory?.totalSeats || 1)) * 100}%"></div>
                            </div>
                            <span class="small text-muted">${seats} left</span>
                        </td>
                        <td>${statusBadge}</td>
                        <td>
                            <button type="button" class="btn btn-sm btn-outline-secondary btn-edit-inventory" data-id="${doc.id}" data-price="${price}" data-status="${data.status === 'active' ? 'active' : 'inactive'}" title="Edit"><i class="fas fa-edit"></i></button>
                        </td>
                    </tr>
                `;
            });

            tableBody.innerHTML = rows;
            tableBody.querySelectorAll('.btn-edit-inventory').forEach((btn) => {
                btn.addEventListener('click', async () => {
                    const id = btn.getAttribute('data-id');
                    const currentPrice = btn.getAttribute('data-price') || '0';
                    const currentStatus = btn.getAttribute('data-status') || 'active';
                    const newPrice = parseFloat(prompt('Base fare (SAR):', currentPrice));
                    if (isNaN(newPrice)) return;
                    const rawStatus = prompt('Status (active / inactive):', currentStatus);
                    const newStatus = String(rawStatus || currentStatus).toLowerCase() === 'inactive' ? 'inactive' : 'active';
                    try {
                        await updateInventoryItem(id, newPrice, newStatus);
                    } catch (err) {
                        console.error('Inventory update failed:', err);
                        alert('Could not update the inventory item.');
                    }
                });
            });

        } catch (error) {
            console.error("Firebase Schema Read Error:", error);
            tableBody.innerHTML = `<tr><td colspan="7" class="text-center p-4 text-danger fw-bold">Data mapping failed. Check browser console for JSON syntax errors.</td></tr>`;
        }
    }
})();