import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AuthContext } from './auth-context'
import { getAuthClient } from './authClient'

const sameUser = (a, b) =>
  a === b || (a !== null && b !== null && a.uid === b.uid && a.email === b.email && a.displayName === b.displayName)

export function AuthProvider({ children }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState({ status: 'loading', user: null, error: null })
  const lastUid = useRef(undefined)

  useEffect(() => {
    let active = true
    let unsubscribe = () => {}

    getAuthClient()
      .then((client) => {
        if (!active) return
        unsubscribe = client.onChange((user) => {
          const uid = user?.uid ?? null
          // Someone else signed in (or out): drop the previous person's cached profile and orders.
          if (lastUid.current !== undefined && lastUid.current !== uid) {
            queryClient.removeQueries({ queryKey: ['me'] })
            queryClient.removeQueries({ queryKey: ['orders'] })
          }
          lastUid.current = uid
          const status = user ? 'signedIn' : 'signedOut'
          setState((prev) => (prev.status === status && sameUser(prev.user, user) ? prev : { status, user, error: null }))
        })
      })
      .catch((error) => {
        if (active) setState({ status: 'error', user: null, error })
      })

    return () => {
      active = false
      unsubscribe()
    }
  }, [queryClient])

  const value = useMemo(
    () => ({
      ...state,
      signIn: async (email, password) => (await getAuthClient()).signIn(email, password),
      signUp: async ({ name, email, password }) => (await getAuthClient()).signUp({ name, email, password }),
      resetPassword: async (email) => (await getAuthClient()).resetPassword(email),
      signOut: async () => (await getAuthClient()).signOut(),
    }),
    [state],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
