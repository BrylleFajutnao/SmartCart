import { formatMoney } from '../../lib/money'
import { deliveryInfo, orderNumber, orderStatus, orderTotals, paymentStatus, placedLabel } from '../../orders/format'
import { Card, Row, Rows } from '../ui/Card'
import { Pill } from '../ui/Pill'
import styles from './OrderParts.module.css'

const pesoShort = (cents) => (cents % 100 === 0 ? formatMoney(cents).replace(/\.00$/, '') : formatMoney(cents))

export function StatusPill({ order }) {
  const status = orderStatus(order)
  return <Pill tone={status.tone}>{status.label}</Pill>
}

export function PaymentPill({ order }) {
  const payment = paymentStatus(order)
  return <Pill tone={payment.tone}>{payment.label}</Pill>
}

/**
 * "Order Information" (Order Details screen) or "Order Details" (confirmation) card, with the
 * rows in each frame's order. Delivery rows only appear when the API says how the order ships
 * (mock mode today).
 */
export function OrderInfoCard({ order, variant = 'details' }) {
  const delivery = deliveryInfo(order)
  const number = <Row label="Order number" value={orderNumber(order)} strong />
  const status = <Row label="Order status" value={<StatusPill order={order} />} />
  const payment = <Row label="Payment status" value={<PaymentPill order={order} />} />
  const priority = delivery ? <Row label="Priority" value={delivery.priority} strong /> : null

  if (variant === 'confirmation') {
    return (
      <Card title="Order Details">
        <Rows>
          {number}
          {payment}
          {status}
          {priority}
          {delivery ? <Row label="Est. fulfillment" value={delivery.eta} strong /> : null}
        </Rows>
      </Card>
    )
  }
  return (
    <Card title="Order Information">
      <Rows>
        {number}
        <Row label="Placed" value={placedLabel(order.createdAt)} strong />
        {status}
        {payment}
        {delivery ? <Row label="Fulfillment" value={delivery.fulfillment} strong className={styles.small} /> : null}
        {priority}
      </Rows>
    </Card>
  )
}

/** "Items" card: one line per product and the order total. */
export function OrderItemsCard({ order, className = '' }) {
  const totals = orderTotals(order)
  return (
    <Card title="Items" className={className}>
      <Rows>
        {order.items.map((item) => (
          <Row
            key={item.productId}
            label={`${item.name} ×${item.quantity}`}
            value={pesoShort(item.unitPriceCents * item.quantity)}
          />
        ))}
        {totals.discountCents > 0 ? (
          <Row label="Discounts" value={`−${formatMoney(totals.discountCents)}`} tone="success" />
        ) : null}
        {totals.shippingCents > 0 ? <Row label="Shipping" value={formatMoney(totals.shippingCents)} /> : null}
        <Row label="Total" value={formatMoney(totals.totalCents, order.currency)} total />
      </Rows>
    </Card>
  )
}

const STEP_ORDER = ['pending', 'queued', 'processing', 'fulfilled']

/** Desktop "Fulfillment Progress" timeline, driven by the order's status and timestamps. */
export function FulfillmentProgress({ order }) {
  const delivery = deliveryInfo(order)
  const reached = STEP_ORDER.indexOf(order.status)
  const closed = order.status === 'cancelled' || order.status === 'expired'
  const steps = [
    { label: 'Order placed', done: true },
    { label: 'Payment confirmed', done: Boolean(order.confirmedAt) },
    {
      label: delivery?.priority === 'High' ? 'Processing (priority queue)' : 'Processing',
      done: reached >= 2,
      current: order.status === 'queued',
    },
    { label: 'Shipped', done: reached >= 3 },
    { label: 'Delivered', done: false },
  ]
  if (closed) {
    steps.splice(steps.findIndex((s) => !s.done), Infinity, {
      label: order.status === 'expired' ? 'Expired: not paid in time' : 'Cancelled',
      done: true,
      closed: true,
    })
  }
  return (
    <Card title="Fulfillment Progress">
      <ol className={styles.timeline}>
        {steps.map((step) => (
          <li
            key={step.label}
            className={`${styles.step} ${step.done ? styles.done : ''} ${step.current ? styles.current : ''} ${step.closed ? styles.closed : ''}`}
          >
            <span className={styles.marker} aria-hidden="true" />
            <span>{step.label}</span>
            <span className="visually-hidden">{step.done ? ' (done)' : step.current ? ' (in progress)' : ''}</span>
          </li>
        ))}
      </ol>
    </Card>
  )
}
