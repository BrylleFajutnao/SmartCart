import { deviceOrderIds, forgetOrders } from '../orders/deviceOrders'
import { request } from './client'
import { isApiError, isMissingEndpoint } from './errors'

const segment = (value) => encodeURIComponent(String(value))
const lines = (items) => items.map(({ productId, quantity }) => ({ productId, quantity }))

/** Design endpoints the API answered "No route" for: not asked again until the page reloads. */
const missingEndpoints = new Set()

/** Call a design endpoint; use `fallback()` when the API doesn't have it (yet). */
async function withFallback(name, call, fallback) {
  if (!missingEndpoints.has(name)) {
    try {
      return await call()
    } catch (err) {
      if (!isMissingEndpoint(err)) throw err
      missingEndpoints.add(name)
    }
  }
  return fallback()
}

/**
 * One function per endpoint in docs/API.md. Each resolves with the useful part of the response.
 * Functions marked "design" call endpoints the live API doesn't have yet (mock mode has them);
 * they fall back through withFallback() instead of failing.
 */
export const api = {
  /** -> { items: Product[], nextCursor: number | null } */
  listProducts({ limit = 24, cursor = null, signal } = {}) {
    const query = new URLSearchParams({ limit: String(limit) })
    if (cursor !== null && cursor !== undefined) query.set('cursor', String(cursor))
    return request(`/api/products?${query}`, { signal })
  },

  /** -> Product */
  async getProduct(productId, { signal } = {}) {
    return (await request(`/api/products/${segment(productId)}`, { signal })).product
  },

  /** -> { productId, sku, available, inStock, updatedAt } */
  async getStock(productId, { signal } = {}) {
    return (await request(`/api/stock/${segment(productId)}`, { signal })).stock
  },

  /** -> the signed-in user's profile (role, VIP status) */
  async getMe({ signal } = {}) {
    return (await request('/api/users/me', { auth: true, signal })).user
  },

  /**
   * design: price a cart before checkout (discounts, delivery options, totals).
   * -> quote, or null when the API can't quote yet (live mode today).
   */
  quote({ items, delivery, signal }) {
    const body = { items: lines(items) }
    if (delivery) body.delivery = delivery
    return withFallback(
      'quote',
      async () => (await request('/api/checkout/quote', { method: 'POST', body, signal })).quote,
      () => null,
    )
  },

  /**
   * Reserve stock and create the order. -> { order, replayed }
   * Reuse the same idempotencyKey when retrying the same attempt (e.g. after a network error).
   * `customer` and `delivery` are design fields: the live API ignores them for now.
   */
  checkout({ items, idempotencyKey, customer, delivery }) {
    const body = { items: lines(items) }
    if (customer) body.customer = customer
    if (delivery) body.delivery = delivery
    return request('/api/orders/checkout', { method: 'POST', auth: true, body, idempotencyKey })
  },

  /** -> Order (orderId is the UUID returned by checkout) */
  async getOrder(orderId, { signal } = {}) {
    return (await request(`/api/orders/${segment(orderId)}`, { auth: true, signal })).order
  },

  /**
   * design: the signed-in user's orders, newest first. -> { items, source }
   * Live API has no list endpoint yet: falls back to the orders placed from this browser
   * (source: 'device').
   */
  listOrders({ uid, signal } = {}) {
    return withFallback(
      'orders',
      async () => ({ items: (await request('/api/orders', { auth: true, signal })).items, source: 'api' }),
      () => ordersFromThisBrowser(uid, signal),
    )
  },

  /** -> the cancelled Order; its reserved stock is released right away */
  async cancelOrder(orderId) {
    return (await request(`/api/orders/${segment(orderId)}/cancel`, { method: 'POST', auth: true })).order
  },

  /**
   * design: pay for a pending order (Stripe sandbox stand-in). -> Order
   * Only the last 4 digits are sent; real card data must go straight to Stripe (C2).
   */
  async payOrder(orderId, { cardLast4 }) {
    const path = `/api/orders/${segment(orderId)}/pay`
    return (await request(path, { method: 'POST', auth: true, body: { cardLast4 } })).order
  },

  /** design: newsletter sign-up ("Stay in the Loop"). */
  subscribe(email) {
    return request('/api/newsletter', { method: 'POST', body: { email } })
  },
}

/** My Orders without GET /api/orders: the orders placed from this browser, fetched one by one. */
async function ordersFromThisBrowser(uid, signal) {
  const ids = deviceOrderIds(uid)
  const results = await Promise.allSettled(ids.map((id) => api.getOrder(id, { signal })))
  const gone = ids.filter((id, i) => results[i].status === 'rejected' && isApiError(results[i].reason, 'NOT_FOUND'))
  if (gone.length > 0) forgetOrders(uid, gone)
  const items = results
    .filter((r) => r.status === 'fulfilled')
    .map((r) => r.value)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return { items, source: 'device' }
}
