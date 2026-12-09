import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA);
admin.initializeApp({ credential: admin.credential.cert(sa) });
const { users } = await admin.auth().listUsers(50);
const own = users.filter(u => (u.multiFactor?.enrolledFactors || []).length);
if (own.length !== 1) { console.log('STOP owner not unique'); process.exit(1) }
const O = own[0].uid;
const rules = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function isOwner() { return signedIn() && request.auth.uid == '${O}'; }
    function isMember(uid) { return exists(/databases/$(database)/documents/members/$(uid)); }
    match /users/{uid}/{doc=**} {
      allow read, write: if signedIn() && request.auth.uid == uid && (uid == '${O}' || isMember(uid));
    }
    match /members/{uid} {
      allow get: if signedIn() && (request.auth.uid == uid || isOwner());
      allow create: if signedIn() && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['code', 'at'])
        && request.resource.data.code is string
        && exists(/databases/$(database)/documents/invites/$(request.resource.data.code));
      allow list, delete: if isOwner();
    }
    match /invites/{code} {
      allow read, create, delete: if isOwner();
    }
  }
}`;

const KEY = 'AIzaSyA4fMkBE2sPVZftGwA1IN4I47Q2YpnImxY', P = sa.project_id, db = admin.firestore();
const FS = `https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents`;
const before = await admin.securityRules().getFirestoreRuleset();
console.log('PREVIOUS', before.name);
await admin.securityRules().releaseFirestoreRulesetFromSource(rules);
console.log('RELEASED new rules; waiting for them to take effect');
await new Promise(r => setTimeout(r, 75000));
async function idTok(uid){ const ct = await admin.auth().createCustomToken(uid); const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: ct, returnSecureToken: true }) }); return (await r.json()).idToken }
const call = async (tok, method, path, body) => (await fetch(FS + path, { method, headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).status;
const TS = 'zz-test-stranger', TF = 'zz-test-friend', CODE = 'ZZTEST' + Math.random().toString(36).slice(2, 8).toUpperCase();
let ok = true; const chk = (name, got, want) => { const pass = want.includes(got); ok = ok && pass; console.log('LIVE', pass ? 'PASS' : 'FAIL', name, got) };
try {
  for (const u of [TS, TF]) { try { await admin.auth().deleteUser(u) } catch (e) {} await admin.auth().createUser({ uid: u }) }
  const ts = await idTok(TS), tf = await idTok(TF);
  const doc = { fields: { kv: { mapValue: { fields: { a: { stringValue: '1' } } } } } };
  chk('stranger writes own space (should be blocked)', await call(ts, 'PATCH', `/users/${TS}/shani/m_test`, doc), [403]);
  chk('stranger reads own space (should be blocked)', await call(ts, 'GET', `/users/${TS}/shani/m_test`), [403]);
  chk('join with a bad code (should be blocked)', await call(tf, 'PATCH', `/members/${TF}?currentDocument.exists=false`, { fields: { code: { stringValue: 'NOPE1234' }, at: { integerValue: '1' } } }), [403]);
  await db.doc('invites/' + CODE).set({ at: Date.now(), test: true });
  chk('join with a valid code', await call(tf, 'PATCH', `/members/${TF}?currentDocument.exists=false`, { fields: { code: { stringValue: CODE }, at: { integerValue: '1' } } }), [200]);
  chk('join as someone else (should be blocked)', await call(tf, 'PATCH', `/members/${TS}?currentDocument.exists=false`, { fields: { code: { stringValue: CODE }, at: { integerValue: '1' } } }), [403]);
  chk('friend writes own diary', await call(tf, 'PATCH', `/users/${TF}/shani/m_test`, doc), [200]);
  chk('friend reads own diary', await call(tf, 'GET', `/users/${TF}/shani/m_test`), [200]);
  chk('friend reads owner diary (should be blocked)', await call(tf, 'GET', `/users/${O}/shani/settings`), [403]);
  chk('friend writes owner diary (should be blocked)', await call(tf, 'PATCH', `/users/${O}/shani/zz_test`, doc), [403]);
  chk('friend lists invite codes (should be blocked)', await call(tf, 'GET', `/invites`), [403]);
  chk('friend makes an invite code (should be blocked)', await call(tf, 'PATCH', `/invites/ZZFAKE01`, { fields: { at: { integerValue: '1' } } }), [403]);
  chk('friend reads server config (should be blocked)', await call(tf, 'GET', `/config/vapid`), [403]);
} catch (e) { ok = false; console.log('LIVEERR', String(e).slice(0, 300)) }
for (const u of [TS, TF]) { try { await admin.auth().deleteUser(u) } catch (e) {} }
for (const p of [`members/${TF}`, `members/${TS}`, `users/${TF}/shani/m_test`, `users/${TS}/shani/m_test`, `invites/${CODE}`]) { try { await db.doc(p).delete() } catch (e) {} }
console.log('CLEANED UP test accounts');
if (!ok) { await admin.securityRules().releaseFirestoreRuleset(before.name); console.log('ROLLED BACK to previous rules') } else console.log('ALL LIVE CHECKS PASSED, new rules stay on');
process.exit(0);
const D = '/databases/(default)/documents';
const ex = (path, v) => ({ function: 'exists', args: [{ exactValue: D + path }], result: { value: v } });
const T = (name, exp, uid, method, path, mocks = [], data) => ({ name, tc: { expectation: exp, request: { ...(uid ? { auth: { uid } } : {}), path: D + path, method, ...(data ? { resource: { data } } : {}) }, functionMocks: mocks } });
const tests = [
  T('owner reads own diary', 'ALLOW', O, 'get', `/users/${O}/shani/m_2026-12`),
  T('owner writes own push', 'ALLOW', O, 'update', `/users/${O}/push/subs`, [], { devices: {} }),
  T('owner reads own settings', 'ALLOW', O, 'list', `/users/${O}/shani/x`),
  T('stranger without invite reads own space', 'DENY', 'S1', 'get', '/users/S1/shani/m', [ex('/members/S1', false)]),
  T('stranger without invite writes own space', 'DENY', 'S1', 'update', '/users/S1/shani/m', [ex('/members/S1', false)], { kv: {} }),
  T('friend reads own diary', 'ALLOW', 'F1', 'get', '/users/F1/shani/m', [ex('/members/F1', true)]),
  T('friend writes own diary', 'ALLOW', 'F1', 'update', '/users/F1/shani/m', [ex('/members/F1', true)], { kv: {} }),
  T('friend reads owner diary', 'DENY', 'F1', 'get', `/users/${O}/shani/m`, [ex('/members/F1', true)]),
  T('owner reads friend diary', 'DENY', O, 'get', '/users/F1/shani/m', [ex('/members/F1', true)]),
  T('signed out reads owner diary', 'DENY', null, 'get', `/users/${O}/shani/m`),
  T('friend joins with valid code', 'ALLOW', 'F1', 'create', '/members/F1', [ex('/invites/GOODCODE', true)], { code: 'GOODCODE', at: 1 }),
  T('friend joins with bad code', 'DENY', 'F1', 'create', '/members/F1', [ex('/invites/BADCODE', false)], { code: 'BADCODE', at: 1 }),
  T('joining as someone else', 'DENY', 'F1', 'create', '/members/F2', [ex('/invites/GOODCODE', true)], { code: 'GOODCODE', at: 1 }),
  T('friend lists invite codes', 'DENY', 'F1', 'list', '/invites/x'),
  T('friend makes invite code', 'DENY', 'F1', 'create', '/invites/ZZZ', [], { at: 1 }),
  T('owner lists invite codes', 'ALLOW', O, 'list', '/invites/x'),
  T('owner makes invite code', 'ALLOW', O, 'create', '/invites/ABCDEFGH', [], { at: 1 }),
  T('friend reads config', 'DENY', 'F1', 'get', '/config/vapid'),
];
try { const rs = await admin.securityRules().createRuleset(admin.securityRules().createRulesFileFromSource('firestore.rules', rules)); console.log('COMPILED', rs.name); await admin.securityRules().deleteRuleset(rs.name); console.log('CAN CREATE+DELETE') } catch (e) { console.log('CREATEERR', e.code, String(e.message).slice(0, 300)) }
