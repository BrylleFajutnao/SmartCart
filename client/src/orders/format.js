/*
 * How orders are shown. The API speaks in statuses and cents; the design speaks in
 * "Processing", "Paid", "High priority", "SC-1004".
 */

/** Short reference for people: SC- plus the start of the order's UUID (the numeric id stays private). */
export function orderNumber(order) {
  return `SC-${order.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`
}

const STATUS = {
  pending: { label: 'Pending', tone: 'gold', tab: 'pending' },
  queued: { label: 'Processing', tone: 'navy', tab: 'processing' },
  processing: { label: 'Processing', tone: 'navy', tab: 'processing' },
  fulfilled: { label: 'Completed', tone: 'green', tab: 'completed' },
  cancelled: { label: 'Cancelled', tone: 'red', tab: 'closed' },
  expired: { label: 'Expired', tone: 'beige', tab: 'closed' },
}

/** My Orders tabs, in the design's order. */
export const ORDER_TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'processing', label: 'Processing' },
  { id: 'completed', label: 'Completed' },
  { id: 'closed', label: 'Failed / Cancelled' },
]

export const orderStatus = (order) => STATUS[order.status] ?? { label: order.status, tone: 'beige', tab: 'closed' }

/** Payments aren't tracked by the API yet, so this is derived from the order's lifecycle. */
export function paymentStatus(order) {
  if (order.confirmedAt) {
    return order.status === 'cancelled' ? { label: 'Refunded', tone: 'beige' } : { label: 'Paid', tone: 'green' }
  }
  return { label: 'Not paid', tone: 'beige' }
}

const DELIVERY = {
  standard: { label: 'Standard', priority: 'Normal', eta: '2–3 days', fulfillment: 'Normal queue · 2–3 days' },
  express: { label: 'Express', priority: 'High', eta: 'Within 24 hrs', fulfillment: 'Priority queue · within 24 hrs' },
}

/** null when the API didn't say (live mode today): the rows are then left out. */
export const deliveryInfo = (order) => DELIVERY[order.delivery] ?? null

export const itemCount = (order) => order.items.reduce((sum, item) => sum + item.quantity, 0)

export const itemsSummary = (order) => order.items.map((item) => `${item.name} ×${item.quantity}`).join(', ')

/** Totals the way the design lists them: gross subtotal, all discounts together, shipping, total. */
export function orderTotals(order) {
  const grossCents = order.items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0)
  const lineDiscounts = order.items.reduce((sum, item) => sum + (item.discountCents ?? 0), 0)
  return {
    grossCents,
    discountCents: lineDiscounts + (order.discountCents ?? 0),
    shippingCents: order.shippingCents ?? 0,
    taxCents: order.taxCents ?? 0,
    totalCents: order.totalCents,
  }
}

const dateFormat = new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'short', year: 'numeric' })
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

/** "Just now", "12 min ago", "Today", "Yesterday", "Oct 3, 2026". */
export function placedLabel(value, now = new Date()) {
  const date = new Date(value)
  const minutes = Math.floor((now - date) / 60_000)
  if (minutes < 2) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return dateFormat.format(date)
}

/** First name for "Thank you, Alex!". */
export function firstName(...candidates) {
  const name = candidates.find((value) => typeof value === 'string' && value.trim())
  return name ? name.trim().split(/\s+/)[0] : null
}
