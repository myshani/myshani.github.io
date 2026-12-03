import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = admin.firestore();
for (const u of await db.collection('users').listDocuments()) {
  const ref = db.doc(`users/${u.id}/push/subs`), devs = ((await ref.get()).data() || {}).devices || {};
  const byEp = {};
  for (const [id, d] of Object.entries(devs)) { const ep = JSON.parse(d.sub).endpoint; (byEp[ep] = byEp[ep] || []).push([id, d.at]) }
  const del = {};
  for (const list of Object.values(byEp)) { list.sort((a, b) => b[1] - a[1]); for (const [id] of list.slice(1)) del[id] = admin.firestore.FieldValue.delete() }
  if (Object.keys(del).length) await ref.set({ devices: del }, { merge: true });
  console.log('CLEAN removed', Object.keys(del).length, 'duplicate(s); devices left', Object.keys(devs).length - Object.keys(del).length);
}
