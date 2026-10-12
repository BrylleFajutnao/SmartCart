import { getApps, initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth'
import { FIREBASE_AUTH_EMULATOR_HOST, firebaseConfig } from '../lib/config'

const toUser = (user) => ({ uid: user.uid, email: user.email, displayName: user.displayName })

export function createFirebaseAuth() {
  const config = { ...firebaseConfig }
  // The emulator accepts any API key.
  if (FIREBASE_AUTH_EMULATOR_HOST && !config.apiKey) config.apiKey = 'emulator'

  const missing = [
    ['VITE_FIREBASE_API_KEY', config.apiKey],
    ['VITE_FIREBASE_PROJECT_ID', config.projectId],
  ].filter(([, value]) => !value)
  if (missing.length > 0) {
    throw new Error(
      `Firebase is not configured: set ${missing.map(([name]) => name).join(' and ')} in client/.env ` +
        '(or VITE_API_MODE=mock to run without Firebase).',
    )
  }

  const app = getApps()[0] ?? initializeApp(config)
  const auth = getAuth(app)
  if (FIREBASE_AUTH_EMULATOR_HOST) {
    connectAuthEmulator(auth, `http://${FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true })
  }

  return {
    /** Fires with the user (or null) on sign-in, sign-out, token refresh and profile updates. */
    onChange(callback) {
      return onIdTokenChanged(auth, (user) => callback(user ? toUser(user) : null))
    },

    async signIn(email, password) {
      const { user } = await signInWithEmailAndPassword(auth, email.trim(), password)
      return toUser(user)
    },

    async signUp({ name, email, password }) {
      const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password)
      if (name?.trim()) {
        await updateProfile(user, { displayName: name.trim() })
        // New token, so the API sees the name on its first request.
        await user.getIdToken(true)
      }
      return toUser(user)
    },

    resetPassword(email) {
      return sendPasswordResetEmail(auth, email.trim())
    },

    signOut() {
      return signOut(auth)
    },

    async getIdToken(forceRefresh = false) {
      return auth.currentUser ? auth.currentUser.getIdToken(forceRefresh) : null
    },
  }
}
