import { isRouteErrorResponse, useRouteError } from 'react-router'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/States'

/** Last line of defence: a render error anywhere shows this instead of a blank page. */
export function RouteError() {
  const error = useRouteError()
  console.error(error)
  const title = isRouteErrorResponse(error) ? `${error.status} ${error.statusText}` : 'Something went wrong'
  return (
    <div style={{ padding: '48px 24px' }}>
      <EmptyState
        title={title}
        text="Try reloading the page. If it keeps happening, let the team know what you were doing."
        action={
          <Button size="md" onClick={() => window.location.assign('/')}>
            Back to the shop
          </Button>
        }
      />
    </div>
  )
}
