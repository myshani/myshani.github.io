import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = admin.firestore();
const { users } = await admin.auth().listUsers(10);
for (const u of users) {
  const snap = await db.collection(`users/${u.uid}/shani`).get();
  for (const d of snap.docs) { const kv = d.data().kv || {}; if (kv['shani:speedlog']) { const log = JSON.parse(kv['shani:speedlog']); for (const e of log) console.log('SPEED', JSON.stringify({ ...e, t: new Date(e.t + 330*60e3).toISOString().slice(5,16) })) } }
}
