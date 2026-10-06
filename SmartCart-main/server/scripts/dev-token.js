'use strict';

/*
 * Prints a Firebase ID token so you can call the API with curl or Postman before the React app
 * exists:
 *
 *   npm run -s dev:token -- --email tester@example.com --password secret123 --signup   (first time)
 *   npm run -s dev:token -- --email tester@example.com --password secret123
 *
 * Real project: needs FIREBASE_WEB_API_KEY in server/.env and the Email/Password sign-in provider
 * enabled in the Firebase console. With FIREBASE_AUTH_EMULATOR_HOST set it talks to the local
 * Auth emulator instead (any API key works there).
 *
 * The token goes to stdout (TOKEN=$(npm run -s dev:token -- ...)); details go to stderr.
 */
const path = require('node:path');
const { parseArgs } = require('node:util');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      password: { type: 'string' },
      signup: { type: 'boolean', default: false },
    },
  });
  if (!values.email || !values.password) {
    throw new Error('Usage: npm run -s dev:token -- --email <email> --password <password> [--signup]');
  }

  const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const apiKey = process.env.FIREBASE_WEB_API_KEY || (emulatorHost ? 'emulator' : '');
  if (!apiKey) {
    throw new Error('Set FIREBASE_WEB_API_KEY in server/.env (Firebase console: Project settings, General).');
  }

  const base = emulatorHost
    ? `http://${emulatorHost}/identitytoolkit.googleapis.com/v1`
    : 'https://identitytoolkit.googleapis.com/v1';
  const endpoint = values.signup ? 'accounts:signUp' : 'accounts:signInWithPassword';

  const res = await fetch(`${base}/${endpoint}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: values.email, password: values.password, returnSecureToken: true }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Firebase refused: ${body.error?.message ?? `HTTP ${res.status}`}`);

  process.stdout.write(`${body.idToken}\n`);
  console.error(
    `Signed in as ${body.email} (uid ${body.localId}) on ${emulatorHost ? 'the Auth emulator' : 'Firebase'}; ` +
      `token valid for about ${Math.round(Number(body.expiresIn) / 60)} minutes.`,
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
