/*
 * Mock version of the pricing the design shows (flowchart C1 will move this server-side):
 *   - Bulk discount: 5% off a product when you buy 3 or more of it
 *   - Cart discount: 10% off when the cart is ₱5,000+ after bulk discounts
 *   - Delivery: Standard (free, normal queue) or Express (₱150, high-priority queue)
 * Amounts are integer centavos, rounded half up, so the Figma example comes out exactly:
 * ₱6,295.00 - ₱194.85 - ₱610.02 + ₱150.00 = ₱5,640.13.
 */
export const BULK_MIN_QUANTITY = 3
export const BULK_RATE = 0.05
export const CART_DISCOUNT_THRESHOLD_CENTS = 500000
export const CART_DISCOUNT_RATE = 0.1

export const DELIVERY_OPTIONS = [
  {
    id: 'standard',
    label: 'Standard',
    description: 'Normal queue · 2–3 days',
    feeCents: 0,
    priority: 'normal',
    eta: '2–3 days',
  },
  {
    id: 'express',
    label: 'Express',
    description: 'High-priority queue · within 24 hrs',
    feeCents: 15000,
    priority: 'high',
    eta: 'Within 24 hrs',
  },
]

const roundCents = (value) => Math.round(value)
const peso = (cents) => `₱${(cents / 100).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`

/** lines: [{ productId, name, quantity, unitPriceCents }] */
export function priceCart(lines, deliveryId = 'standard') {
  const delivery = DELIVERY_OPTIONS.find((option) => option.id === deliveryId) ?? DELIVERY_OPTIONS[0]
  const notices = []
  let bulkTotal = 0

  const priced = lines.map((line) => {
    const grossCents = line.unitPriceCents * line.quantity
    const discountCents = line.quantity >= BULK_MIN_QUANTITY ? roundCents(grossCents * BULK_RATE) : 0
    if (discountCents > 0) {
      bulkTotal += discountCents
      notices.push(`Bulk discount applied: 5% off ${line.name} (${BULK_MIN_QUANTITY}+ items)`)
    }
    return { ...line, grossCents, discountCents, lineTotalCents: grossCents - discountCents }
  })

  const subtotalCents = priced.reduce((sum, line) => sum + line.grossCents, 0)
  const afterBulk = subtotalCents - bulkTotal
  const cartDiscount = afterBulk >= CART_DISCOUNT_THRESHOLD_CENTS ? roundCents(afterBulk * CART_DISCOUNT_RATE) : 0

  const discounts = []
  if (bulkTotal > 0) discounts.push({ code: 'BULK_5', label: 'Bulk discount (5%)', amountCents: bulkTotal })
  if (cartDiscount > 0) discounts.push({ code: 'CART_10', label: 'Cart discount (10%)', amountCents: cartDiscount })
  const discountCents = bulkTotal + cartDiscount

  return {
    lines: priced,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    subtotalCents,
    discounts,
    discountCents,
    orderDiscountCents: cartDiscount,
    delivery: { selected: delivery.id, options: DELIVERY_OPTIONS },
    shippingCents: delivery.feeCents,
    totalCents: subtotalCents - discountCents + delivery.feeCents,
    priority: delivery.priority,
    notices,
    hints: [`Spend ${peso(CART_DISCOUNT_THRESHOLD_CENTS)}+ for 10% off your cart`],
  }
}
