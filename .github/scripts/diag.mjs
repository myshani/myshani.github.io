import admin from 'firebase-admin';
import crypto from 'crypto';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const H = 'd0a512f7d06a4a2d6398d4e1fe9b356e521de0bd62ff99d4fce2ed11d6ce395f';
const { users } = await admin.auth().listUsers(200);
const u = users.find(x => x.email && crypto.createHash('sha256').update(x.email.toLowerCase()).digest('hex') === H);
if (!u) { console.log('DIAG none'); process.exit(0) }
console.log('DIAG lastSignIn', u.metadata.lastSignInTime, 'lastRefresh', u.metadata.lastRefreshTime);
const db = admin.firestore();
const s = (await db.doc(`users/${u.uid}/shani/settings`).get()).data() || {};
console.log('DIAG settings keys', Object.keys(s.kv || {}).join(','), '| dmDays', s.kv?.['shani:dmDays'], '| stamp', s.u?.['shani:dmDays'], '| tpl has Fast?', /Fast/.test(s.kv?.['shani:tpl'] || ''));
for (const m of ['2026-12', '2027-01']) {
  const d = (await db.doc(`users/${u.uid}/shani/m_${m}`).get()).data() || {};
  const ks = Object.keys(d.kv || {}).map(k => k.slice(8)).sort();
  console.log('DIAG pages', m, ks.map(k => k + (new Date(k + 'T12:00:00Z').getUTCDay() === 2 ? '(Tue' + (/(^|\n)Fast/.test(d.kv['shani:d:' + k]) ? ',has Fast' : ',no Fast') + ')' : '')).join(' '));
}
