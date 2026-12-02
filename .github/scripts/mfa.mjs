/* One-time: switch on two-step sign-in (authenticator codes) for Shani's Firebase project. */
import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA || '{}');
if (!sa.project_id) { console.log('FIREBASE_SA missing'); process.exit(1) }
const { access_token: T } = await admin.credential.cert(sa).getAccessToken();
const P = sa.project_id, h = { Authorization: 'Bearer ' + T, 'Content-Type': 'application/json' };
let r = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/config`, { headers: h });
console.log('config', r.status, JSON.stringify((await r.json()).mfa || {}));
r = await fetch(`https://identitytoolkit.googleapis.com/v2/projects/${P}/identityPlatform:initializeAuth`, { method: 'POST', headers: h, body: '{}' });
console.log('upgrade', r.status, (await r.text()).slice(0, 300));
r = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${P}/config?updateMask=mfa`, { method: 'PATCH', headers: h,
  body: JSON.stringify({ mfa: { state: 'ENABLED', providerConfigs: [{ state: 'ENABLED', totpProviderConfig: { adjacentIntervals: 5 } }] } }) });
const t = await r.text(); console.log('mfa', r.status, t.slice(0, 800));
if (!r.ok) process.exit(1);
