/* Shani reminders: sends "@ 3:00 PM" lines from today's page as notifications.
   Runs every ~10 minutes on GitHub. Each run looks ahead 22 minutes and waits until the exact minute,
   so reminders land on time even when GitHub starts the job late. Late ones (up to 60 min) are still sent.
   Needs one GitHub secret: FIREBASE_SA (the Firebase service-account JSON). */
import admin from 'firebase-admin';
import webpush from 'web-push';

const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('FIREBASE_SA secret not added yet'); process.exit(0) }
admin.initializeApp({ credential: admin.credential.cert(sa) });
const db = admin.firestore();

const IST = 330 * 60e3, LATE = 60 * 60e3, AHEAD = 22 * 60e3;
const pad = n => String(n).padStart(2, '0');
const istKey = ms => { const d = new Date(ms + IST); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` };
const REM = /@\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i;
const markOf = t => { let m = t.match(/^(#|X|₹)(\s|$)/); if (m) return m[1]; m = t.match(/\s(#|X|x|₹)$/); return m ? (m[1] === 'x' ? 'X' : m[1]) : null };
const clean = t => t.replace(/^(#|X|₹)\s+/, '').replace(/\s+(#|X|x|₹)$/, '').replace(REM, '').replace(/\s{2,}/g, ' ').replace(/^[\s\-–—:·]+|[\s\-–—:·]+$/g, '').trim();
const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));

async function vapidKeys() {
  const ref = db.doc('config/vapid');
  let s = await ref.get();
  if (!s.exists) { const k = webpush.generateVAPIDKeys(); try { await ref.create({ pub: k.publicKey, priv: k.privateKey, at: Date.now() }) } catch (e) {} s = await ref.get() }
  return s.data();
}

async function remindersFor(uid, now) {
  const out = [];
  for (const dk of new Set([istKey(now - LATE), istKey(now), istKey(now + AHEAD)])) {
    const doc = await db.doc(`users/${uid}/shani/m_${dk.slice(0, 7)}`).get();
    const text = doc.exists && doc.data().kv ? doc.data().kv['shani:d:' + dk] : null;
    if (typeof text !== 'string') continue;
    const [y, mo, d] = dk.split('-').map(Number);
    for (const raw of text.split('\n')) {
      const line = raw.trim(), m = line.match(REM);
      if (!m || markOf(line) === '₹') continue;
      let h = +m[1] % 12; if (m[3].toUpperCase() === 'PM') h += 12;
      const due = Date.UTC(y, mo - 1, d, h, +m[2]) - IST;
      if (due < now - LATE || due > now + AHEAD) continue;
      const body = clean(line) || 'Reminder';
      out.push({ due, dk, body, time: `${+m[1]}:${m[2]} ${m[3].toUpperCase()}`, key: `${dk}|${pad(h)}:${m[2]}|${body.toLowerCase().slice(0, 80)}` });
    }
  }
  return out.sort((a, b) => a.due - b.due);
}

async function stillThere(uid, r) {
  const doc = await db.doc(`users/${uid}/shani/m_${r.dk.slice(0, 7)}`).get();
  const text = doc.exists && doc.data().kv ? doc.data().kv['shani:d:' + r.dk] : '';
  return typeof text === 'string' && text.split('\n').some(raw => { const l = raw.trim(), m = l.match(REM); if (!m || markOf(l) === '₹') return false; let h = +m[1] % 12; if (m[3].toUpperCase() === 'PM') h += 12; return `${r.dk}|${pad(h)}:${m[2]}|${(clean(l) || 'Reminder').toLowerCase().slice(0, 80)}` === r.key });
}

async function claim(uid, key) {
  const ref = db.doc(`users/${uid}/push/sent`);
  return db.runTransaction(async tx => {
    const s = await tx.get(ref); const k = (s.exists && s.data().k) || {};
    if (k[key]) return false;
    const cut = Date.now() - 3 * 864e5; for (const x of Object.keys(k)) if (k[x] < cut) delete k[x];
    k[key] = Date.now(); tx.set(ref, { k }); return true;
  });
}

async function send(uid, r) {
  const subsRef = db.doc(`users/${uid}/push/subs`);
  const devs = ((await subsRef.get()).data() || {}).devices || {};
  const payload = JSON.stringify({ title: `⏰ ${r.time}`, body: r.body, tag: r.key });
  for (const [id, d] of Object.entries(devs)) {
    try { await webpush.sendNotification(JSON.parse(d.sub), payload, { TTL: 3600, urgency: 'high' }); console.log('sent', id, r.time) }
    catch (e) {
      console.log('fail', id, e.statusCode || e.message);
      if (e.statusCode === 404 || e.statusCode === 410) await subsRef.set({ devices: { [id]: admin.firestore.FieldValue.delete() } }, { merge: true });
    }
  }
}

const v = await vapidKeys();
webpush.setVapidDetails('https://myshani.github.io', v.pub, v.priv);
const started = Date.now();
const users = await db.collection('users').listDocuments();
const jobs = [];
for (const u of users) {
  const cfg = db.doc(`users/${u.id}/push/cfg`);
  const c = await cfg.get(); if (!c.exists || c.data().pub !== v.pub) await cfg.set({ pub: v.pub }, { merge: true });
  const subs = await db.doc(`users/${u.id}/push/subs`).get();
  const nDev = subs.exists ? Object.keys(subs.data().devices || {}).length : 0;
  const mine = await remindersFor(u.id, started);
  console.log(`user ${u.id.slice(0, 5)}…: ${nDev} device(s) with reminders on; due now/soon: ${mine.map(r => r.time).join(', ') || 'none'}`);
  if (!nDev) continue;
  for (const r of mine) jobs.push({ uid: u.id, r });
}
jobs.sort((a, b) => a.r.due - b.r.due);
console.log(`${users.length} users, ${jobs.length} reminders in window`);
for (const { uid, r } of jobs) {
  await sleep(r.due - Date.now());
  if (!(await stillThere(uid, r))) { console.log('changed, skip', r.time); continue }
  if (!(await claim(uid, r.key))) { console.log('already sent', r.time); continue }
  await send(uid, r);
}
process.exit(0);
