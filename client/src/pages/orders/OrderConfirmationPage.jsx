import { Navigate, useParams } from 'react-router'
import { useOrder } from '../../api/queries'
import { isApiError } from '../../api/errors'
import { useAuth } from '../../auth/auth-context'
import { Icon } from '../../components/Icon'
import { Screen } from '../../components/layout/Screen'
import { OrderInfoCard, OrderItemsCard } from '../../components/order/OrderParts'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States'
import { firstName } from '../../orders/format'
import styles from './OrderConfirmationPage.module.css'

export function OrderConfirmationPage() {
  const { orderId } = useParams()
  const order = useOrder(orderId)
  const { user } = useAuth()

  if (order.isPending) {
    return (
      <Screen title="Order Confirmed" desktopTitle={false}>
        <PageLoader label="Loading your order" />
      </Screen>
    )
  }
  if (order.error) {
    return (
      <Screen title="Order Confirmed" back="/orders" desktopTitle={false}>
        {isApiError(order.error, 'NOT_FOUND') ? (
          <EmptyState title="Order not found" action={<Button to="/orders" size="md">My Orders</Button>} />
        ) : (
          <ErrorState title="Couldn't load your order" error={order.error} onRetry={() => order.refetch()} />
        )}
      </Screen>
    )
  }

  const o = order.data
  // Not paid yet: this isn't a confirmation, it's a payment.
  if (!o.confirmedAt && o.status === 'pending') return <Navigate to={`/orders/${o.id}/pay`} replace />
  if (!o.confirmedAt) return <Navigate to={`/orders/${o.id}`} replace />

  const name = firstName(o.customer?.fullName, user.displayName)
  const viewOrders = (
    <Button to="/orders" block>
      View My Orders
    </Button>
  )

  return (
    <Screen title="Order Confirmed" titleAs="p" desktopTitle={false} bottomBar={viewOrders}>
      <div className={styles.success}>
        <span className={styles.check} aria-hidden="true">
          <Icon name="check" size={44} strokeWidth={3} />
        </span>
        <h1 className={styles.thanks}>Thank you{name ? `, ${name}` : ''}!</h1>
        <p className={styles.sub}>
          <span className="only-mobile">Payment received</span>
          <span className="only-desktop">Your payment was received and your order is being processed.</span>
        </p>
      </div>
      <div className={styles.columns}>
        <OrderInfoCard order={o} variant="confirmation" />
        <OrderItemsCard order={o} />
      </div>
      <div className={`${styles.cta} only-desktop`}>{viewOrders}</div>
    </Screen>
  )
}
