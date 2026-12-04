'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

let auth;

/** server/serviceAccountKey.json (git-ignored), or the file GOOGLE_APPLICATION_CREDENTIALS names. */
function serviceAccount() {
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '..', '..', 'serviceAccountKey.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

/**
 * Firebase Admin Auth, initialised once. Verifying ID tokens only needs the project id; a service
 * account key, when present, also allows Admin APIs that change users.
 */
function firebaseAuth() {
  if (auth) return auth;

  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error('FIREBASE_PROJECT_ID is not set. Copy server/.env.example to server/.env and fill it in.');
  }
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.NODE_ENV === 'production') {
    throw new Error(
      'FIREBASE_AUTH_EMULATOR_HOST is set while NODE_ENV=production. The server would trust emulator tokens: remove it.',
    );
  }

  const key = process.env.FIREBASE_AUTH_EMULATOR_HOST ? null : serviceAccount();
  if (key && key.project_id !== projectId) {
    throw new Error(`serviceAccountKey.json is for "${key.project_id}" but FIREBASE_PROJECT_ID is "${projectId}".`);
  }
  const app = getApps()[0] ?? initializeApp(key ? { projectId, credential: cert(key) } : { projectId });
  auth = getAuth(app);
  return auth;
}

/**
 * Verify a Firebase ID token (signature, expiry, audience, issuer). Resolves with the decoded
 * claims (uid, email, name, ...); rejects with a FirebaseAuthError (code "auth/...").
 */
async function verifyIdToken(idToken) {
  return firebaseAuth().verifyIdToken(idToken);
}

module.exports = { firebaseAuth, verifyIdToken };
