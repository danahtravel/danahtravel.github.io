// ==========================================
// 2. HR & TASK OPERATIONS ENGINE (`admin/js/hr-operations.js`)
// ==========================================
import { 
  collection, getDocs, doc, updateDoc, addDoc, serverTimestamp, query, where, orderBy 
} from "https://www.gstatic.com/firebasejs/12.14.0/firebase-firestore.js";

const db = window.DanahFirebase.db;
const auth = window.DanahFirebase.auth;

export async function logStaffAction(actionType, targetResource, details) {
  try {
    const user = auth.currentUser;
    if (!user) return;
    
    await addDoc(collection(db, 'staff_audit_trail'), {
      actorUid: user.uid,
      actorEmail: user.email,
      action: actionType,
      target: targetResource,
      details: details,
      timestamp: serverTimestamp()
    });
  } catch (err) {
    console.error("Audit log write failed:", err);
  }
}

export async function assignTask(collectionName, docId, staffUid) {
  try {
    const docRef = doc(db, collectionName, docId);
    await updateDoc(docRef, {
      assignedTo: staffUid,
      status: 'in_progress',
      updatedAt: serverTimestamp()
    });
    await logStaffAction('ASSIGN_TASK', `${collectionName}/${docId}`, { assignedTo: staffUid });
    return true;
  } catch (err) {
    console.error("Task assignment failed:", err);
    return false;
  }
}

