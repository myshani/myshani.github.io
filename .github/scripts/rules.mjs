import admin from 'firebase-admin';
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SA)) });
try { const r = await admin.securityRules().getFirestoreRuleset(); console.log('RULES>>>\n' + r.source[0].content + '\n<<<RULES') } catch (e) { console.log('RULES-ERR', e.code, e.message) }
const { users } = await admin.auth().listUsers(50);
console.log('USERS', users.length, users.map(u => (u.multiFactor?.enrolledFactors?.length ? 'mfa' : 'nomfa') + ':' + (u.metadata.lastSignInTime || '')).join(' | '));
