import admin from 'firebase-admin';
const sa = JSON.parse(process.env.FIREBASE_SA);
admin.initializeApp({ credential: admin.credential.cert(sa) });
const tok = (await admin.credential.cert(sa).getAccessToken()).access_token;
const r = await fetch(`https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)`, { headers: { Authorization: 'Bearer ' + tok } });
const j = await r.json(); console.log('LOC', j.locationId || JSON.stringify(j).slice(0, 300));
