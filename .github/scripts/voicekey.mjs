import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const H = '81b04e7aa8aeba17f5c83fbbf2ac7aa79a3eab4f6c05b59635b53280db6bfc63';
const { users } = await admin.auth().listUsers(100);
const u = users.filter(x => (x.multiFactor?.enrolledFactors || []).length);
console.log('users', users.length, 'with 2-step', u.length);
if (u.length !== 1) { console.log('ambiguous, stop'); process.exit(1) }
const db = admin.firestore();
await db.doc('config/voice').set({ keys: { [H]: u[0].uid } }, { merge: true });
await db.doc(`users/${u[0].uid}/push/voice`).set({ off: false, at: Date.now() }, { merge: true });
console.log('voice key registered');
