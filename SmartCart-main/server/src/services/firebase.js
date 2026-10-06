'use strict';

const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

let auth;

/**
 * Firebase Admin Auth, initialised once. Verifying ID tokens only needs the project id: no
 * service account is required until you call Admin APIs that change users.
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

  const app = getApps()[0] ?? initializeApp({ projectId });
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
