import { newId } from '../lib/ids'
import { readJson, writeJson } from '../lib/storage'
import { decodeMockToken } from './mockAuth'
import { DELIVERY_OPTIONS, priceCart } from './pricing'
import { SAMPLE_PRODUCTS } from './seed'

/*
 * In-browser fake of the Express API for VITE_API_MODE=mock (and the tests).
 *
 * The endpoints that exist in server/ behave the same here: routes, JSON shapes, status codes,
 * error codes, stock reservation, idempotent checkout and the 15-minute hold (docs/API.md).
 *
 * It also implements what the Figma design needs but the API doesn't have yet, so the whole
 * design can be clicked through in mock mode. In live mode these return 404 and the UI falls
 * back (see README):
 *   POST /api/checkout/quote   discounts + delivery options      (flowchart C1/C3)
 *   GET  /api/orders           order history
 *   POST /api/orders/:id/pay   Stripe sandbox stand-in           (C2)
 *   POST /api/newsletter       "Stay in the Loop"
 *   checkout body: customer details + delivery (standard | express)
 * Paid orders also move through the queue on their own (queued -> processing -> fulfilled)
 * so My Orders shows every status, like the BullMQ worker will (C3).
 */
const DB_KEY = 'smartcart.mock.db.v2'
const CURRENCY = 'PHP'
const HOLD_MS = 15 * 60 * 1000
const MAX_LINES = 100
const MAX_QUANTITY = 1000
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let options = { persist: true, latencyMs: 300, workerSpeed: 1 }
let db = null

/** Tests: configureMockServer({ persist: false, latencyMs: 0 }). workerSpeed 0 stops the fake worker. */
export function configureMockServer(next) {
  options = { ...options, ...next }
  db = null
}

/** Back to the sample catalog with no users or orders. */
export function resetMockServer() {
  db = freshDb()
  save()
}

/** Test helper: change a product's physical stock. */
export function setMockStock(productId, onHand) {
  const product = load().products.find((p) => p.id === productId)
  product.onHand = onHand
  product.updatedAt = new Date().toISOString()
  save()
}

/** Test helper: the raw mock database. */
export function mockDb() {
  return load()
}

function freshDb() {
  const now = new Date().toISOString()
  return {
    products: SAMPLE_PRODUCTS.map((p, index) => ({
      id: index + 1,
      sku: p.sku,
      name: p.name,
      subtitle: p.subtitle ?? null,
      category: p.category ?? null,
      description: p.description ?? null,
      imageUrl: p.imageUrl ?? null,
      priceCents: p.priceCents,
      compareAtCents: p.compareAtCents ?? null,
      rating: p.rating ?? null,
      saleWindowHours: p.saleWindowHours ?? null,
      promotion: p.promotion ?? null,
      isActive: true,
      onHand: p.stock,
      reserved: 0,
      updatedAt: now,
    })),
    users: {},
    orders: [],
    newsletter: [],
  }
}

function save() {
  if (options.persist) writeJson(DB_KEY, db)
}

function load() {
  if (!db) db = (options.persist && readJson(DB_KEY, null)) || freshDb()
  advanceOrders()
  return db
}

/** Expire unpaid holds, and move paid orders through the queue like the worker would. */
function advanceOrders() {
  const now = Date.now()
  let changed = false
  for (const order of db.orders) {
    if (order.status === 'pending' && Date.parse(order.reservationExpiresAt) <= now) {
      releaseStock(order)
      order.status = 'expired'
      order.cancelledAt = new Date(now).toISOString()
      changed = true
      continue
    }
    if (!options.workerSpeed || !order.confirmedAt) continue
    const paidFor = (now - Date.parse(order.confirmedAt)) * options.workerSpeed
    const startAfter = order.priority === 'high' ? 15_000 : 45_000
    const shipAfter = order.priority === 'high' ? 120_000 : 300_000
    if (order.status === 'queued' && paidFor >= startAfter) {
      order.status = 'processing'
      changed = true
    }
    if (order.status === 'processing' && paidFor >= shipAfter) {
      deductStock(order)
      order.status = 'fulfilled'
      order.fulfilledAt = new Date(now).toISOString()
      changed = true
    }
  }
  if (changed) save()
}

function eachProduct(order, fn) {
  const now = new Date().toISOString()
  for (const item of order.items) {
    const product = db.products.find((p) => p.id === item.productId)
    fn(product, item.quantity)
    product.updatedAt = now
  }
}

const releaseStock = (order) => eachProduct(order, (p, qty) => (p.reserved -= qty))
const deductStock = (order) =>
  eachProduct(order, (p, qty) => {
    p.reserved -= qty
    p.onHand -= qty
  })

// ---------------------------------------------------------------------------------------------
// HTTP plumbing
// ---------------------------------------------------------------------------------------------

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

const fail = (status, code, message, details) => {
  throw new HttpError(status, code, message, details)
}

function toPositiveId(value, name) {
  const n = typeof value === 'string' && /^\d{1,15}$/.test(value) ? Number(value) : value
  if (!Number.isSafeInteger(n) || n <= 0) fail(400, 'VALIDATION_FAILED', `${name} must be a positive integer`)
  return n
}

function parseBody(raw) {
  try {
    return raw ? JSON.parse(raw) : undefined
  } catch {
    return fail(400, 'MALFORMED_JSON', 'Request body is not valid JSON')
  }
}

function requireUser(headers) {
  const match = /^Bearer\s+(\S+)$/i.exec(headers.get('authorization') ?? '')
  if (!match) fail(401, 'UNAUTHENTICATED', 'Missing "Authorization: Bearer <Firebase ID token>" header')
  const claims = decodeMockToken(match[1])
  if (!claims) fail(401, 'UNAUTHENTICATED', 'Invalid or expired ID token', { reason: 'argument-error' })

  let user = db.users[claims.uid]
  if (!user) {
    user = {
      firebaseUid: claims.uid,
      email: claims.email ?? null,
      displayName: claims.name ?? null,
      role: 'customer',
      vipTier: 'none',
      vipActive: false,
      vipExpiresAt: null,
      createdAt: new Date().toISOString(),
    }
    db.users[claims.uid] = user
    save()
  } else if ((claims.email && claims.email !== user.email) || (claims.name && claims.name !== user.displayName)) {
    user.email = claims.email ?? user.email
    user.displayName = claims.name ?? user.displayName
    save()
  }
  return user
}

/** Rolling sale window so the "Ends in" countdown always has something to count down. */
function saleEndsAt(product, now = Date.now()) {
  if (!product.saleWindowHours || !product.compareAtCents) return null
  const windowMs = product.saleWindowHours * 3600_000
  return new Date(Math.ceil((now + 1) / windowMs) * windowMs).toISOString()
}

const productJson = (p) => ({
  id: p.id,
  sku: p.sku,
  name: p.name,
  description: p.description,
  imageUrl: p.imageUrl,
  priceCents: p.priceCents,
  currency: CURRENCY,
  available: p.onHand - p.reserved,
  inStock: p.onHand - p.reserved > 0,
  // Design-only fields (not in the live API yet)
  subtitle: p.subtitle,
  category: p.category,
  compareAtCents: p.compareAtCents,
  rating: p.rating,
  saleEndsAt: saleEndsAt(p),
  promotion: p.promotion,
})

const orderJson = (o) => ({
  id: o.id,
  status: o.status,
  currency: o.currency,
  subtotalCents: o.subtotalCents,
  discountCents: o.orderDiscountCents,
  shippingCents: o.shippingCents,
  taxCents: 0,
  totalCents: o.totalCents,
  appliedDiscounts: o.appliedDiscounts,
  reservationExpiresAt: o.status === 'pending' ? o.reservationExpiresAt : null,
  createdAt: o.createdAt,
  confirmedAt: o.confirmedAt,
  fulfilledAt: o.fulfilledAt,
  cancelledAt: o.cancelledAt,
  items: o.items.map((item) => ({ ...item })),
  // Design-only fields
  customer: o.customer,
  delivery: o.delivery,
  priority: o.priority,
})

function activeProduct(id) {
  const product = db.products.find((p) => p.id === id)
  if (!product || !product.isActive) fail(404, 'NOT_FOUND', 'Product not found')
  return product
}

function findOrder(orderId, user) {
  const order = UUID_RE.test(orderId) ? db.orders.find((o) => o.id === orderId.toLowerCase()) : null
  if (!order || order.userUid !== user.firebaseUid) fail(404, 'NOT_FOUND', 'Order not found')
  return order
}

// ---------------------------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------------------------

function parseQueryInt(value, name, { min, max, fallback }) {
  if (value === null || value === '') return fallback
  if (!/^-?\d{1,15}$/.test(value)) fail(400, 'VALIDATION_FAILED', `${name} must be an integer`)
  const n = Number(value)
  if (n < min || n > max) fail(400, 'VALIDATION_FAILED', `${name} must be between ${min} and ${max}`)
  return n
}

function listProducts(url) {
  const limit = parseQueryInt(url.searchParams.get('limit'), 'limit', { min: 1, max: 100, fallback: 24 })
  const rawCursor = url.searchParams.get('cursor')
  const cursor = rawCursor === null ? null : toPositiveId(rawCursor, 'cursor')
  const rows = db.products
    .filter((p) => p.isActive && (cursor === null || p.id < cursor))
    .sort((a, b) => b.id - a.id)
  const items = rows.slice(0, limit)
  return json(200, {
    items: items.map(productJson),
    nextCursor: rows.length > limit ? items[items.length - 1].id : null,
  })
}

function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    fail(400, 'VALIDATION_FAILED', 'items must be a non-empty array of { productId, quantity }')
  }
  const quantities = new Map()
  for (const item of items) {
    const productId = toPositiveId(item?.productId, 'productId')
    if (!Number.isSafeInteger(item?.quantity) || item.quantity <= 0) {
      fail(400, 'VALIDATION_FAILED', 'quantity must be a positive integer')
    }
    quantities.set(productId, (quantities.get(productId) ?? 0) + item.quantity)
  }
  if (quantities.size > MAX_LINES) {
    fail(400, 'VALIDATION_FAILED', `An order can contain at most ${MAX_LINES} different products`)
  }
  const lines = [...quantities].map(([productId, quantity]) => ({ productId, quantity }))
  if (lines.some((line) => line.quantity > MAX_QUANTITY)) {
    fail(400, 'VALIDATION_FAILED', `quantity cannot exceed ${MAX_QUANTITY} per product`)
  }
  return lines.sort((a, b) => a.productId - b.productId)
}

function deliveryId(value) {
  if (value === undefined || value === null) return 'standard'
  if (!DELIVERY_OPTIONS.some((option) => option.id === value)) {
    fail(400, 'VALIDATION_FAILED', 'delivery must be "standard" or "express"')
  }
  return value
}

/** Price lines against the catalog; throws PRODUCT_UNAVAILABLE like the real checkout. */
function priceLines(lines, delivery) {
  const products = new Map(db.products.map((p) => [p.id, p]))
  const unavailable = lines.filter((l) => !products.get(l.productId)?.isActive).map((l) => l.productId)
  if (unavailable.length > 0) {
    fail(409, 'PRODUCT_UNAVAILABLE', 'One or more products are unavailable', { productIds: unavailable })
  }
  const pricing = priceCart(
    lines.map((l) => {
      const p = products.get(l.productId)
      return { productId: p.id, sku: p.sku, name: p.name, quantity: l.quantity, unitPriceCents: p.priceCents }
    }),
    delivery,
  )
  const shortages = lines
    .map((l) => {
      const p = products.get(l.productId)
      return { productId: l.productId, sku: p.sku, requested: l.quantity, available: p.onHand - p.reserved }
    })
    .filter((s) => s.available < s.requested)
  return { pricing, shortages, products }
}

function quote(rawBody) {
  const body = parseBody(rawBody)
  const lines = normalizeItems(body?.items)
  const { pricing, shortages } = priceLines(lines, deliveryId(body?.delivery))
  return json(200, { quote: { currency: CURRENCY, ...pricing, shortages } })
}

function cleanCustomer(customer) {
  if (!customer || typeof customer !== 'object') return null
  const field = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
  return {
    fullName: field(customer.fullName, 120),
    phone: field(customer.phone, 40),
    email: field(customer.email, 320),
    address: field(customer.address, 300),
  }
}

function checkout(headers, rawBody) {
  const user = requireUser(headers)
  const body = parseBody(rawBody)
  const lines = normalizeItems(body?.items)
  const delivery = deliveryId(body?.delivery)
  const key = headers.get('idempotency-key') || null
  if (key && key.length > 64) {
    fail(400, 'VALIDATION_FAILED', 'idempotencyKey must be a string of at most 64 characters')
  }

  if (key) {
    const existing = db.orders.find((o) => o.userUid === user.firebaseUid && o.idempotencyKey === key)
    if (existing) return json(200, { order: orderJson(existing), replayed: true })
  }

  const { pricing, shortages, products } = priceLines(lines, delivery)
  if (shortages.length > 0) fail(409, 'OUT_OF_STOCK', 'Not enough stock for one or more items', shortages)

  const now = new Date()
  for (const line of lines) products.get(line.productId).reserved += line.quantity
  const order = {
    id: newId().toLowerCase(),
    userUid: user.firebaseUid,
    idempotencyKey: key,
    status: 'pending',
    currency: CURRENCY,
    subtotalCents: pricing.lines.reduce((sum, l) => sum + l.lineTotalCents, 0),
    orderDiscountCents: pricing.orderDiscountCents,
    shippingCents: pricing.shippingCents,
    totalCents: pricing.totalCents,
    appliedDiscounts: pricing.discounts,
    reservationExpiresAt: new Date(now.getTime() + HOLD_MS).toISOString(),
    createdAt: now.toISOString(),
    confirmedAt: null,
    fulfilledAt: null,
    cancelledAt: null,
    customer: cleanCustomer(body?.customer),
    delivery,
    priority: pricing.priority,
    items: pricing.lines.map((l) => ({
      productId: l.productId,
      sku: l.sku,
      name: l.name,
      unitPriceCents: l.unitPriceCents,
      quantity: l.quantity,
      discountCents: l.discountCents,
      lineTotalCents: l.lineTotalCents,
    })),
  }
  db.orders.push(order)
  save()
  return json(201, { order: orderJson(order), replayed: false }, { location: `/api/orders/${order.id}` })
}

function pay(headers, orderId, rawBody) {
  const user = requireUser(headers)
  const order = findOrder(orderId, user)
  const body = parseBody(rawBody) ?? {}
  if (order.status !== 'pending') {
    if (order.confirmedAt) return json(200, { order: orderJson(order), replayed: true })
    fail(409, 'INVALID_ORDER_STATE', `Cannot pay for an order that is ${order.status}`, {
      status: order.status,
      action: 'pay',
    })
  }
  // Stripe's test card for a decline: 4000 0000 0000 0002.
  if (body.cardLast4 === '0002') fail(402, 'PAYMENT_DECLINED', 'Your card was declined. Try another card.')
  order.status = 'queued'
  order.confirmedAt = new Date().toISOString()
  save()
  return json(200, { order: orderJson(order), replayed: false })
}

function cancel(headers, orderId) {
  const user = requireUser(headers)
  const order = findOrder(orderId, user)
  if (order.status === 'pending' || order.status === 'queued') {
    releaseStock(order)
    order.status = 'cancelled'
    order.cancelledAt = new Date().toISOString()
    save()
  } else if (order.status !== 'cancelled' && order.status !== 'expired') {
    fail(409, 'INVALID_ORDER_STATE', `Cannot cancel an order that is ${order.status}`, {
      status: order.status,
      action: 'cancel',
    })
  }
  return json(200, { order: orderJson(order) })
}

function subscribe(rawBody) {
  const email = parseBody(rawBody)?.email
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    fail(400, 'VALIDATION_FAILED', 'Enter a valid email address')
  }
  if (!db.newsletter.includes(email.trim().toLowerCase())) db.newsletter.push(email.trim().toLowerCase())
  save()
  return json(201, { subscribed: true })
}

function route(method, url, headers, body) {
  load()
  const path = url.pathname.replace(/\/+$/, '') || '/'
  let m

  if (method === 'GET' && path === '/health') return json(200, { status: 'ok', db: 'up' })
  if (method === 'GET' && path === '/api/products') return listProducts(url)
  if (method === 'GET' && (m = /^\/api\/products\/([^/]+)$/.exec(path))) {
    const product = activeProduct(toPositiveId(decodeURIComponent(m[1]), 'productId'))
    return json(200, { product: productJson(product) })
  }
  if (method === 'GET' && (m = /^\/api\/stock\/([^/]+)$/.exec(path))) {
    const p = activeProduct(toPositiveId(decodeURIComponent(m[1]), 'productId'))
    const available = p.onHand - p.reserved
    return json(
      200,
      { stock: { productId: p.id, sku: p.sku, available, inStock: available > 0, updatedAt: p.updatedAt } },
      { 'cache-control': 'no-store' },
    )
  }
  if (method === 'GET' && path === '/api/users/me') return json(200, { user: requireUser(headers) })
  if (method === 'POST' && path === '/api/checkout/quote') return quote(body)
  if (method === 'POST' && path === '/api/orders/checkout') return checkout(headers, body)
  if (method === 'GET' && path === '/api/orders') {
    const user = requireUser(headers)
    const items = db.orders
      .filter((o) => o.userUid === user.firebaseUid)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(orderJson)
    return json(200, { items })
  }
  if (method === 'GET' && (m = /^\/api\/orders\/([^/]+)$/.exec(path))) {
    return json(200, { order: orderJson(findOrder(decodeURIComponent(m[1]), requireUser(headers))) })
  }
  if (method === 'POST' && (m = /^\/api\/orders\/([^/]+)\/cancel$/.exec(path))) {
    return cancel(headers, decodeURIComponent(m[1]))
  }
  if (method === 'POST' && (m = /^\/api\/orders\/([^/]+)\/pay$/.exec(path))) {
    return pay(headers, decodeURIComponent(m[1]), body)
  }
  if (method === 'POST' && path === '/api/newsletter') return subscribe(body)
  fail(404, 'NOT_FOUND', `No route for ${method} ${path}`)
}

/** Drop-in replacement for fetch() used by src/api/client.js in mock mode. */
export async function mockFetch(input, init = {}) {
  const url = new URL(typeof input === 'string' ? input : input.url, 'http://mock.smartcart.local')
  const method = (init.method ?? 'GET').toUpperCase()
  if (options.latencyMs > 0) await new Promise((resolve) => setTimeout(resolve, options.latencyMs))
  if (init.signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')

  try {
    return route(method, url, new Headers(init.headers), init.body)
  } catch (err) {
    if (err instanceof HttpError) {
      const error = { code: err.code, message: err.message }
      if (err.details !== undefined) error.details = err.details
      return json(err.status, { error })
    }
    console.error('Mock API failed:', err)
    return json(500, { error: { code: 'INTERNAL', message: 'Something went wrong' } })
  }
}
