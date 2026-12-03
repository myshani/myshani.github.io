import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const db = admin.firestore();
for (const u of await db.collection('users').listDocuments()) {
  const subs = (await db.doc(`users/${u.id}/push/subs`).get()).data() || {};
  for (const [id, d] of Object.entries(subs.devices || {})) { const s = JSON.parse(d.sub); console.log('DEV', id, new URL(s.endpoint).host, s.endpoint.slice(-12), (d.ua || '').replace(/[^A-Za-z0-9 ;()/._-]/g, '').slice(0, 70), new Date(d.at).toISOString()) }
  const sent = (await db.doc(`users/${u.id}/push/sent`).get()).data() || {};
  for (const [k, t] of Object.entries(sent.k || {})) if (k.startsWith('2026-12-03')) console.log('SENT', k.split('|').slice(0, 2).join(' '), new Date(t).toISOString());
}
