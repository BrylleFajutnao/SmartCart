const env = import.meta.env

/**
 * "live": real Express API + Firebase Auth (default).
 * "mock": in-browser fake API and sign-in, no server or Firebase needed (flowchart F4 "mock data first").
 * `npm run dev:mock` (vite --mode mock) or VITE_API_MODE=mock turns it on.
 */
export const API_MODE = env.VITE_API_MODE === 'mock' || env.MODE === 'mock' ? 'mock' : 'live'

/** API origin. Empty = same origin: `npm run dev` proxies /api to the Express server. */
export const API_URL = (env.VITE_API_URL ?? '').replace(/\/+$/, '')

/** Firebase web app config (Firebase console > Project settings > Your apps). */
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
}

/** e.g. "127.0.0.1:9099" to sign in against the local Firebase Auth emulator. */
export const FIREBASE_AUTH_EMULATOR_HOST = env.VITE_FIREBASE_AUTH_EMULATOR_HOST || ''

/** How often product pages re-check live stock, in milliseconds. */
export const STOCK_POLL_MS = 5000
