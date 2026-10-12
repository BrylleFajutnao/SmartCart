import { Navigate, Outlet, useLocation } from 'react-router'
import { ErrorState, PageLoader } from '../components/ui/States'
import { useAuth } from './auth-context'

/** Gate for signed-in screens: sends visitors to /login?next=<where they were going>. */
export function RequireAuth() {
  const { status, error } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <PageLoader label="Checking your sign-in" />
  if (status === 'error') return <ErrorState title="Sign-in is not set up" error={error} />
  if (status !== 'signedIn') {
    const next = `${location.pathname}${location.search}`
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />
  }
  return <Outlet />
}
