/* Shani reminders on Google Cloud: called every minute by Cloud Scheduler.
   Sends "@ 3:00 PM" lines from today's Shani page as notifications to every device where reminders are on.
   Late reminders (up to 60 min, e.g. after an outage) are still sent once; each reminder is sent only once. */
const functions = require('@google-cloud/functions-framework');
const admin = require('firebase-admin');
const webpush = require('web-push');
const crypto = require('crypto');
const { parse, sayDay, SEC, SEC_NAME } = require('./parse');
admin.initializeApp();
const db = admin.firestore();

const IST = 330 * 60e3, LATE = 60 * 60e3, AHEAD = 30e3;
const pad = n => String(n).padStart(2, '0');
const istKey = ms => { const d = new Date(ms + IST); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` };
const REM = /@\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i;
const markOf = t => { let m = t.match(/^(#|X|₹)(\s|$)/); if (m) return m[1]; m = t.match(/\s(#|X|x|₹)$/); return m ? (m[1] === 'x' ? 'X' : m[1]) : null };
const clean = t => t.replace(/^(#|X|₹)\s+/, '').replace(/\s+(#|X|x|₹)$/, '').replace(REM, '').replace(/\s{2,}/g, ' ').replace(/^[\s\-–—:·]+|[\s\-–—:·]+$/g, '').trim();

let vapid = null;
async function vapidKeys() {
  if (vapid) return vapid;
  const ref = db.doc('config/vapid');
  let s = await ref.get();
  if (!s.exists) { const k = webpush.generateVAPIDKeys(); try { await ref.create({ pub: k.publicKey, priv: k.privateKey, at: Date.now() }) } catch (e) {} s = await ref.get() }
  vapid = s.data(); webpush.setVapidDetails('https://myshani.github.io', vapid.pub, vapid.priv); return vapid;
}

async function due(uid, now) {
  const out = [];
  const inbox = Object.values(((await db.doc(`users/${uid}/push/inbox`).get()).data() || {}).items || {});
  for (const dk of new Set([istKey(now - LATE), istKey(now)])) {
    const doc = await db.doc(`users/${uid}/shani/m_${dk.slice(0, 7)}`).get();
    let text = doc.exists && doc.data().kv ? doc.data().kv['shani:d:' + dk] : null;
    const extra = inbox.filter(i => i.day === dk && i.time).map(i => `${i.text} @ ${i.time}`);
    if (typeof text !== 'string') text = '';
    text += '\n' + extra.join('\n');
    const [y, mo, d] = dk.split('-').map(Number);
    for (const raw of text.split('\n')) {
      const line = raw.trim(), m = line.match(REM);
      if (!m || markOf(line) === '₹') continue;
      let h = +m[1] % 12; if (m[3].toUpperCase() === 'PM') h += 12;
      const at = Date.UTC(y, mo - 1, d, h, +m[2]) - IST;
      if (at < now - LATE || at > now + AHEAD) continue;
      const body = clean(line) || 'Reminder';
      out.push({ body, time: `${+m[1]}:${m[2]} ${m[3].toUpperCase()}`, key: `${dk}|${pad(h)}:${m[2]}|${body.toLowerCase().slice(0, 80)}` });
    }
  }
  return out;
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

functions.http('remind', async (req, res) => {
  const now = Date.now(), v = await vapidKeys(), log = [];
  for (const u of await db.collection('users').listDocuments()) {
    const cfg = db.doc(`users/${u.id}/push/cfg`);
    const c = await cfg.get(); if (!c.exists || c.data().pub !== v.pub) await cfg.set({ pub: v.pub }, { merge: true });
    const subsRef = db.doc(`users/${u.id}/push/subs`);
    const devs = ((await subsRef.get()).data() || {}).devices || {};
    if (!Object.keys(devs).length) continue;
    for (const r of await due(u.id, now)) {
      if (!(await claim(u.id, r.key))) continue;
      const payload = JSON.stringify({ title: `⏰ ${r.time}`, body: r.body, tag: r.key });
      const seen = new Set();
      for (const [id, d] of Object.entries(devs)) {
        let ep = ''; try { ep = JSON.parse(d.sub).endpoint } catch (x) {} if (seen.has(ep)) continue; seen.add(ep);
        try { await webpush.sendNotification(JSON.parse(d.sub), payload, { TTL: 3600, urgency: 'high' }); log.push(`sent ${r.time} → ${id}`) }
        catch (e) { log.push(`fail ${id} ${e.statusCode || e.message}`); if (e.statusCode === 404 || e.statusCode === 410) await subsRef.set({ devices: { [id]: admin.firestore.FieldValue.delete() } }, { merge: true }) }
      }
    }
  }
  console.log(log.join('; ') || 'nothing due');
  res.status(200).send(log.join('\n') || 'nothing due');
});

/* Voice add (Siri): add-only. The key can add a line; it can never read anything. */
const SAY_SECS = 'Work, Personal, Food, Dispatches or Bookings';
functions.http('add', async (req, res) => {
  res.set('Content-Type', 'text/plain; charset=utf-8');
  try {
    const b = typeof req.body === 'object' && req.body ? req.body : {};
    const k = String(b.k || req.query.k || ''), uid = String(b.u || req.query.u || ''), said = String(b.t || '').trim();
    if (k.length < 20 || !/^[A-Za-z0-9]{10,40}$/.test(uid)) return res.send('Shani: this shortcut has no valid link. Make a new one in Shani, Set up Siri.');
    const h = crypto.createHash('sha256').update(k).digest('hex');
    const v = (await db.doc(`users/${uid}/push/voice`).get()).data() || {};
    if (!v.h || v.h.length !== 64 || !crypto.timingSafeEqual(Buffer.from(v.h), Buffer.from(h))) return res.send('Shani: this Siri link is not valid any more. Make a new one in Shani, Set up Siri.');
    if (v.off) return res.send('Shani: voice add is switched off in the app.');
    if (!said) return res.send('I did not catch anything. Nothing was added.');
    const p = parse(said);
    const chosen = String(b.s || '').toLowerCase().trim();
    if (chosen) p.sec = SEC[chosen] || SEC[chosen.replace(/s$/, '')] || null;
    if (!p.text) return res.send('I did not catch the task. Nothing was added.');
    if (!p.sec) return res.send(`Which section for: ${p.text}? ${SAY_SECS}.`);
    const id = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
    await db.doc(`users/${uid}/push/inbox`).set({ items: { [id]: { text: p.text, sec: p.sec, day: p.day, time: p.time, said, at: Date.now() } } }, { merge: true });
    res.send(`Added to ${SEC_NAME[p.sec]}, ${sayDay(p.day)}: ${p.text}${p.time ? `, with a reminder at ${p.time}` : ''}.`);
  } catch (e) { console.error(e); res.status(500).send('Shani could not add that. Please try again.') }
});
