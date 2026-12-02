import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const r = await admin.auth().listUsers(10);
for (const u of r.users) console.log('user', u.uid.slice(0, 5) + '…', 'emailVerified:', u.emailVerified, 'second steps:', (u.multiFactor?.enrolledFactors || []).map(f => f.factorId + ' (' + (f.displayName || '') + ', added ' + f.enrollmentTime + ')').join('; ') || 'none');
