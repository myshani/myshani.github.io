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
