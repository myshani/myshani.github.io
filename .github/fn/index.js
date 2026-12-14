/* Shani reminders on Google Cloud: called every minute by Cloud Scheduler.
   Sends "@ 3:00 PM" lines from today's Shani page as notifications to every device where reminders are on.
   Late reminders (up to 60 min, e.g. after an outage) are still sent once; each reminder is sent only once. */
const functions = require('@google-cloud/functions-framework');
const admin = require('firebase-admin');
const webpush = require('web-push');
admin.initializeApp();
const db = admin.firestore();

const LATE = 60 * 60e3, AHEAD = 30e3, HOME = 'Asia/Kolkata';
const pad = n => String(n).padStart(2, '0');
/* Time zones: each device reports where it is; "@ 4:00 PM" means 4 PM in that device's time zone */
const fmts = {};
const okTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true } catch (e) { return false } };
function parts(ms, tz) {
  const f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  const o = {}; for (const x of f.formatToParts(ms)) o[x.type] = x.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute };
}
const offset = (ms, tz) => { const p = parts(ms, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ms / 60e3) * 60e3 };
const dayKey = (ms, tz) => { const p = parts(ms, tz); return `${p.y}-${pad(p.mo)}-${pad(p.d)}` };
const toUTC = (wall, tz, near) => { const g = wall - offset(near, tz); return wall - offset(g, tz) };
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

async function due(uid, now, tz, months) {
  const out = [];
  for (const dk of new Set([dayKey(now - LATE, tz), dayKey(now, tz)])) {
    const mk = dk.slice(0, 7);
    if (!(mk in months)) { const doc = await db.doc(`users/${uid}/shani/m_${mk}`).get(); months[mk] = doc.exists ? doc.data().kv || {} : {} }
    const text = months[mk]['shani:d:' + dk];
    if (typeof text !== 'string') continue;
    const [y, mo, d] = dk.split('-').map(Number);
    for (const raw of text.split('\n')) {
      const line = raw.trim(), m = line.match(REM);
      if (!m || markOf(line) === '₹') continue;
      let h = +m[1] % 12; if (m[3].toUpperCase() === 'PM') h += 12;
      const at = toUTC(Date.UTC(y, mo - 1, d, h, +m[2]), tz, now);
      if (at < now - LATE || at > now + AHEAD) continue;
      const body = clean(line) || 'Reminder';
      out.push({ body, time: `${+m[1]}:${m[2]} ${m[3].toUpperCase()}`, key: `${tz === HOME ? '' : tz + '|'}${dk}|${pad(h)}:${m[2]}|${body.toLowerCase().slice(0, 80)}` });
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
    /* Only users with reminders switched on are checked (1 read for everyone else) */
    const subsRef = db.doc(`users/${u.id}/push/subs`);
    const devs = Object.fromEntries(Object.entries(((await subsRef.get()).data() || {}).devices || {}).filter(([, d]) => d && d.sub));
    if (!Object.keys(devs).length) continue;
    const cfg = db.doc(`users/${u.id}/push/cfg`);
    const c = await cfg.get(); if (!c.exists || c.data().pub !== v.pub) await cfg.set({ pub: v.pub }, { merge: true });
    /* Group devices by their time zone; each group gets its reminders at its own local time */
    const byTz = {};
    for (const [id, d] of Object.entries(devs)) { const tz = d.tz && okTz(d.tz) ? d.tz : HOME; (byTz[tz] = byTz[tz] || {})[id] = d }
    const months = {};
    for (const [tz, group] of Object.entries(byTz)) {
      for (const r of await due(u.id, now, tz, months)) {
        if (!(await claim(u.id, r.key))) continue;
        const payload = JSON.stringify({ title: `⏰ ${r.time}`, body: r.body, tag: r.key });
        const seen = new Set();
        for (const [id, d] of Object.entries(group)) {
          let ep = ''; try { ep = JSON.parse(d.sub).endpoint } catch (x) {} if (seen.has(ep)) continue; seen.add(ep);
          try { await webpush.sendNotification(JSON.parse(d.sub), payload, { TTL: 3600, urgency: 'high' }); log.push(`sent ${r.time} ${tz} → ${id}`) }
          catch (e) { log.push(`fail ${id} ${e.statusCode || e.message}`); if (e.statusCode === 404 || e.statusCode === 410) await subsRef.set({ devices: { [id]: admin.firestore.FieldValue.delete() } }, { merge: true }) }
        }
      }
    }
  }
  console.log(log.join('; ') || 'nothing due');
  res.status(200).send(log.join('\n') || 'nothing due');
});

