import { API_MODE } from '../lib/config'

let clientPromise = null

/**
 * The sign-in backend, loaded once: Firebase Auth in live mode, an in-browser fake in mock mode.
 * Both expose the same methods: onChange, signIn, signUp, resetPassword, signOut, getIdToken.
 */
export function getAuthClient() {
  if (!clientPromise) {
    clientPromise =
      __MOCK_CODE__ && API_MODE === 'mock'
        ? import('../mocks/mockAuth.js').then((m) => m.createMockAuth())
        : import('./firebaseAuth.js').then((m) => m.createFirebaseAuth())
  }
  return clientPromise
}

/** The signed-in user's ID token, or null when signed out. */
export async function getIdToken(forceRefresh = false) {
  const client = await getAuthClient()
  return client.getIdToken(forceRefresh)
}

/** Tests only: forget the loaded client so the next call starts from a signed-out state. */
export function resetAuthClient() {
  clientPromise = null
}
