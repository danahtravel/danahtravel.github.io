/* ============================================================
   set-admin.js  —  LOCAL ONE-OFF.  DO NOT DEPLOY.  DO NOT COMMIT KEYS.
   ------------------------------------------------------------
   Mints the first admin (or hr) directly from your machine using a
   service-account key, so no privileged endpoint is ever exposed on
   the internet. After the first admin exists, grant further roles
   through the authenticated /api/admin/set-role route instead.

   SETUP (once):
     1. Firebase console → Project settings → Service accounts →
        "Generate new private key" → save as  serviceAccountKey.json
        somewhere OUTSIDE the repo (or ensure .gitignore excludes it).
     2. Install deps locally:  npm i firebase-admin

   USAGE:
     GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json \
       node set-admin.js you@danahtravel.sa admin
     # roles: admin | hr | customer   (customer clears admin/hr)
   ============================================================ */

const admin = require('firebase-admin');

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error('✗ Set GOOGLE_APPLICATION_CREDENTIALS to your service-account key path.');
  process.exit(1);
}

const [, , email, role] = process.argv;
if (!email || !['admin', 'hr', 'customer'].includes(role)) {
  console.error('Usage: node set-admin.js <email> <admin|hr|customer>');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.applicationDefault() });

const claims = role === 'admin' ? { admin: true }
             : role === 'hr'    ? { hr: true }
             : {}; // customer / revoke privileges

(async () => {
  try {
    const user = await admin.auth().getUserByEmail(email);
    await admin.auth().setCustomUserClaims(user.uid, claims);
    console.log(`✓ ${email} (${user.uid}) → ${JSON.stringify(claims)}`);
    console.log('  The user must sign out and back in to refresh their token.');
    process.exit(0);
  } catch (e) {
    console.error('✗ Failed:', e.message);
    process.exit(1);
  }
})();