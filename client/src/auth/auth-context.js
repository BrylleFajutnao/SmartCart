import { createContext, use } from 'react'

export const AuthContext = createContext(null)

/**
 * { status: 'loading' | 'signedIn' | 'signedOut' | 'error', user: { uid, email, displayName } | null,
 *   error, signIn(email, password), signUp({ name, email, password }), resetPassword(email), signOut() }
 */
export function useAuth() {
  const auth = use(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}
