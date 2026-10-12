import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useCancelOrder, useOrder } from '../../api/queries'
import { isApiError } from '../../api/errors'
import { Icon } from '../../components/Icon'
import { Screen } from '../../components/layout/Screen'
import { FulfillmentProgress, OrderInfoCard, OrderItemsCard } from '../../components/order/OrderParts'
import { Button } from '../../components/ui/Button'
import { Note } from '../../components/ui/Note'
import { EmptyState, ErrorState, PageLoader } from '../../components/ui/States'
import { features } from '../../lib/features'
import { orderNumber } from '../../orders/format'
import styles from './OrderDetailsPage.module.css'

/** Cancel with a second confirming tap, so a stray click can't cancel a paid order. */
function CancelControls({ order, cancel }) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming) {
    return (
      <Button variant="danger" block onClick={() => setConfirming(true)}>
        Cancel Order
      </Button>
    )
  }
  return (
    <div className={styles.confirm} role="group" aria-label="Confirm cancellation">
      <p>Cancel this order? Its items go back on sale{order.confirmedAt ? ' and you’ll be refunded' : ''}.</p>
      <div className={styles.confirmButtons}>
        <Button variant="secondary" size="md" onClick={() => setConfirming(false)} disabled={cancel.isPending}>
          Keep order
        </Button>
        <Button variant="danger" size="md" loading={cancel.isPending} onClick={() => cancel.mutate(order.id)}>
          Yes, cancel
        </Button>
      </div>
    </div>
  )
}

export function OrderDetailsPage() {
  const { orderId } = useParams()
  const order = useOrder(orderId)
  const cancel = useCancelOrder()

  if (order.isPending) {
    return (
      <Screen title="Order Details" back="/orders" desktopTitle={false}>
        <PageLoader label="Loading your order" />
      </Screen>
    )
  }
  if (order.error) {
    return (
      <Screen title="Order Details" back="/orders" desktopTitle={false}>
        {isApiError(order.error, 'NOT_FOUND') ? (
          <EmptyState
            title="Order not found"
            text="It may belong to another account."
            action={<Button to="/orders" size="md">My Orders</Button>}
          />
        ) : (
          <ErrorState title="Couldn't load this order" error={order.error} onRetry={() => order.refetch()} />
        )}
      </Screen>
    )
  }

  const o = order.data
  // Customers can cancel until a worker starts on the order (API rule).
  const cancellable = o.status === 'pending' || o.status === 'queued'
  const payable = o.status === 'pending' && features.payments

  const actions =
    cancellable || payable ? (
      <div className={styles.actions}>
        {payable ? (
          <Button to={`/orders/${o.id}/pay`} block>
            Pay now
          </Button>
        ) : null}
        {cancellable ? <CancelControls order={o} cancel={cancel} /> : null}
      </div>
    ) : null

  const cancelError = cancel.error ? (
    <Note tone="danger" role="alert">
      {isApiError(cancel.error, 'INVALID_ORDER_STATE')
        ? 'This order is already being prepared, so it can’t be cancelled here.'
        : cancel.error.message}
    </Note>
  ) : null

  return (
    <Screen title="Order Details" titleAs="p" back="/orders" desktopTitle={false} bottomBar={actions}>
      <div className={styles.head}>
        <Link to="/orders" className={`${styles.backLink} only-desktop`}>
          <Icon name="arrow-left" size={16} /> My Orders
        </Link>
        <h1 className={styles.title}>Order {orderNumber(o)}</h1>
      </div>
      <div className={styles.columns}>
        <div className={styles.left}>
          <OrderInfoCard order={o} />
          <OrderItemsCard order={o} />
          <div className="only-mobile">{cancelError}</div>
        </div>
        <div className={`${styles.right} only-desktop`}>
          <FulfillmentProgress order={o} />
          {cancelError}
          {actions}
        </div>
      </div>
    </Screen>
  )
}
