/*
 * Cart state, kept as plain data so it can live in localStorage. Each line keeps a snapshot of
 * the product for display; the server re-prices everything at checkout, so a stale snapshot can
 * never change what the customer is charged.
 */
export const MAX_LINES = 100 // same limits as POST /api/orders/checkout
export const MAX_QUANTITY = 1000

export const emptyCart = Object.freeze({ items: [] })

function clampQuantity(quantity, max) {
  const n = Math.trunc(Number(quantity))
  if (!Number.isFinite(n) || n <= 0) return 0
  const cap = Number.isFinite(max) ? Math.max(0, Math.trunc(max)) : MAX_QUANTITY
  return Math.min(n, MAX_QUANTITY, cap)
}

function toLine(product, quantity) {
  return {
    productId: product.id,
    sku: product.sku,
    name: product.name,
    imageUrl: product.imageUrl ?? null,
    priceCents: product.priceCents,
    currency: product.currency ?? 'PHP',
    quantity,
  }
}

const withoutProducts = (items, productIds) => items.filter((item) => !productIds.includes(item.productId))

export function cartReducer(state, action) {
  switch (action.type) {
    case 'add': {
      // `max` (optional) is the stock currently available, so the cart never asks for more.
      const { product, quantity = 1, max } = action
      const existing = state.items.find((item) => item.productId === product.id)
      if (existing) {
        const next = clampQuantity(existing.quantity + quantity, max)
        if (next === 0) return { items: withoutProducts(state.items, [product.id]) }
        return {
          items: state.items.map((item) => (item.productId === product.id ? toLine(product, next) : item)),
        }
      }
      const next = clampQuantity(quantity, max)
      if (next === 0 || state.items.length >= MAX_LINES) return state
      return { items: [...state.items, toLine(product, next)] }
    }

    case 'setQuantity': {
      const next = clampQuantity(action.quantity, action.max)
      if (next === 0) return { items: withoutProducts(state.items, [action.productId]) }
      return {
        items: state.items.map((item) => (item.productId === action.productId ? { ...item, quantity: next } : item)),
      }
    }

    case 'remove':
      return { items: withoutProducts(state.items, [action.productId]) }

    // After 409 PRODUCT_UNAVAILABLE: details.productIds
    case 'removeProducts':
      return { items: withoutProducts(state.items, action.productIds) }

    // After 409 OUT_OF_STOCK: details = [{ productId, available }]. Lower each line to what is
    // left, dropping lines with nothing left.
    case 'applyShortages': {
      const available = new Map(action.shortages.map((s) => [s.productId, s.available]))
      return {
        items: state.items
          .map((item) =>
            available.has(item.productId)
              ? { ...item, quantity: clampQuantity(Math.min(item.quantity, available.get(item.productId))) }
              : item,
          )
          .filter((item) => item.quantity > 0),
      }
    }

    case 'clear':
      return emptyCart

    // Another browser tab changed the cart.
    case 'replace':
      return sanitizeCart(action.state)

    default:
      return state
  }
}

/** Accepts anything (e.g. JSON from localStorage) and returns a valid cart. */
export function sanitizeCart(value) {
  if (!value || !Array.isArray(value.items)) return emptyCart
  const seen = new Set()
  const items = []
  for (const item of value.items) {
    if (!item || !Number.isSafeInteger(item.productId) || item.productId <= 0 || seen.has(item.productId)) continue
    const quantity = clampQuantity(item.quantity)
    if (quantity === 0 || typeof item.name !== 'string' || !Number.isSafeInteger(item.priceCents)) continue
    seen.add(item.productId)
    items.push({
      productId: item.productId,
      sku: typeof item.sku === 'string' ? item.sku : '',
      name: item.name,
      imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : null,
      priceCents: item.priceCents,
      currency: typeof item.currency === 'string' ? item.currency : 'PHP',
      quantity,
    })
    if (items.length === MAX_LINES) break
  }
  return { items }
}

export const cartCount = (state) => state.items.reduce((sum, item) => sum + item.quantity, 0)

/** Estimate from the snapshots; the order total from the server is authoritative. */
export const cartSubtotalCents = (state) => state.items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0)

/** Changes whenever the cart's products or quantities change (used for idempotency keys). */
export const cartSignature = (items) => items.map((item) => `${item.productId}x${item.quantity}`).join(',')
