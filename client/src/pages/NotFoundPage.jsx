import { Screen } from '../components/layout/Screen'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/States'

export function NotFoundPage() {
  return (
    <Screen title="Page not found" back="/">
      <EmptyState
        title="We couldn’t find that page"
        text="The link may be old, or the page has moved."
        action={
          <Button to="/" size="md">
            Go to the shop
          </Button>
        }
      />
    </Screen>
  )
}
