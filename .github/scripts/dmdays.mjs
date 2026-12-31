import admin from 'firebase-admin';
import crypto from 'crypto';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
const H = 'd0a512f7d06a4a2d6398d4e1fe9b356e521de0bd62ff99d4fce2ed11d6ce395f';
const { users } = await admin.auth().listUsers(200);
const u = users.filter(x => x.email && crypto.createHash('sha256').update(x.email.toLowerCase()).digest('hex') === H);
if (u.length !== 1) { console.log('STOP: account not found', u.length); process.exit(1) }
const ref = admin.firestore().doc(`users/${u[0].uid}/shani/settings`);
const now = Date.now();
await ref.set({ kv: { 'shani:dmDays': JSON.stringify({ 2: ['Fast'] }) }, u: { 'shani:dmDays': now } }, { merge: true });
const d = (await ref.get()).data() || {};
console.log('SET', d.kv && d.kv['shani:dmDays'], 'layout:', d.kv && d.kv['shani:layout']);
