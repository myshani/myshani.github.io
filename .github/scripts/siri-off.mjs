import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = admin.firestore();
await db.doc('config/voice').delete();
const { users } = await admin.auth().listUsers(10);
for (const u of users) { await db.doc(`users/${u.uid}/push/voice`).delete(); await db.doc(`users/${u.uid}/push/inbox`).delete() }
console.log('siri keys removed for', users.length, 'user(s)');
