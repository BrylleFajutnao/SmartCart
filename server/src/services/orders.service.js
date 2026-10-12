'use strict';

const crypto = require('node:crypto');
const { db, withTransaction } = require('../db/knex');
const {
  ValidationError,
  NotFoundError,
  OutOfStockError,
  ProductUnavailableError,
  InvalidOrderStateError,
} = require('./errors');
const { toPositiveId, assertNonNegativeInt } = require('./validate');
const { computePriorityScore } = require('./priority');
const { applyDiscounts: discountEngine } = require('./discounts.service');
const { isStaff } = require('./users.service');
const { STORE_CURRENCY, RESERVATION_HOLD_SECONDS, SHIPPING_FEE_CENTS } = require('./settings');

/** Orders in these statuses hold stock: their lines are counted in inventory.reserved. */
const ACTIVE_STATUSES = Object.freeze(['pending', 'queued', 'processing']);

const MAX_LINES = 100;
const MAX_QUANTITY_PER_LINE = 1000;
const MAX_HOLD_SECONDS = 86_400;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------------------------
// Input normalisation and pricing
// ---------------------------------------------------------------------------------------------

/** Merge duplicate products and sort by product id: the lock order every write path uses. */
function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ValidationError('items must be a non-empty array of { productId, quantity }');
  }
  const quantities = new Map();
  for (const item of items) {
    const productId = toPositiveId(item?.productId, 'productId');
    const quantity = item?.quantity;
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new ValidationError('quantity must be a positive integer');
    }
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
  }
  if (quantities.size > MAX_LINES) {
    throw new ValidationError(`An order can contain at most ${MAX_LINES} different products`);
  }
  const lines = [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
  if (lines.some((line) => line.quantity > MAX_QUANTITY_PER_LINE)) {
    throw new ValidationError(`quantity cannot exceed ${MAX_QUANTITY_PER_LINE} per product`);
  }
  return lines.sort((a, b) => a.productId - b.productId);
}

function normalizeIdempotencyKey(key) {
  if (key === null || key === undefined || key === '') return null;
  if (typeof key !== 'string' || key.length > 64) {
    throw new ValidationError('idempotencyKey must be a string of at most 64 characters');
  }
  return key;
}

/** Default pricing hook: no discounts. Your discount-rules engine replaces it. */
async function noDiscounts() {
  return {};
}

/**
 * Price the cart with the locked product prices, then let the discount hook adjust it.
 *
 * applyDiscounts({ user, lines }) receives lines of
 *   { productId, sku, name, quantity, unitPriceCents, grossCents }
 * and returns (every field optional):
 *   { lineDiscounts: { [productId]: cents }, orderDiscountCents: cents, applied: [...] }
 * `applied` is stored as-is in orders.applied_discounts for audit and display.
 *
 * The hook runs inside the checkout transaction while the product rows are share-locked, and runs
 * again if the transaction is retried: keep it fast and free of side effects. Load your rules
 * before calling placeOrder (or from a cache) and pass a closure that only computes.
 */
async function priceCart({ user, lines, productsById, shippingCents, taxCents, applyDiscounts }) {
  const priced = lines.map((line) => {
    const product = productsById.get(line.productId);
    return {
      productId: line.productId,
      sku: product.sku,
      name: product.name,
      quantity: line.quantity,
      unitPriceCents: product.price_cents,
      grossCents: product.price_cents * line.quantity,
    };
  });

  const result = (await applyDiscounts({ user, lines: priced.map((line) => ({ ...line })) })) ?? {};
  const lineDiscounts = result.lineDiscounts ?? {};

  let subtotalCents = 0;
  for (const line of priced) {
    const discount = lineDiscounts[line.productId] ?? 0;
    if (!Number.isSafeInteger(discount) || discount < 0 || discount > line.grossCents) {
      throw new Error(`applyDiscounts returned an invalid line discount for product ${line.productId}`);
    }
    line.discountCents = discount;
    line.lineTotalCents = line.grossCents - discount;
    subtotalCents += line.lineTotalCents;
  }

  const orderDiscountCents = result.orderDiscountCents ?? 0;
  if (!Number.isSafeInteger(orderDiscountCents) || orderDiscountCents < 0 || orderDiscountCents > subtotalCents) {
    throw new Error('applyDiscounts returned an invalid order discount');
  }

  return {
    lines: priced,
    subtotalCents,
    orderDiscountCents,
    totalCents: subtotalCents - orderDiscountCents + shippingCents + taxCents,
    applied: Array.isArray(result.applied) ? result.applied : [],
  };
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

async function loadOrder(conn, orderId) {
  const order = await conn('orders').where({ id: orderId }).first();
  if (!order) return null;
  order.items = await conn('order_items').where({ order_id: orderId }).orderBy('id');
  return order;
}

async function findOrderByIdempotencyKey(userId, idempotencyKey) {
  const row = await db('orders')
    .select('id')
    .where({ user_id: userId, idempotency_key: idempotencyKey })
    .first();
  return row ? loadOrder(db, row.id) : null;
}

/** Internal lookup (workers, admin). Returns the order with its items, or null. */
async function getOrderById(orderId) {
  return loadOrder(db, toPositiveId(orderId, 'orderId'));
}

/** Lookup by the public UUID, any owner (staff tools). Returns null for malformed ids. */
async function getOrderByPublicId(publicId) {
  if (typeof publicId !== 'string' || !UUID_RE.test(publicId)) return null;
  const row = await db('orders').select('id').where({ public_id: publicId.toLowerCase() }).first();
  return row ? loadOrder(db, row.id) : null;
}

/** Customer-facing lookup: only returns the order if it belongs to this user. */
async function getOrderForUser(publicId, userId) {
  const uid = toPositiveId(userId, 'userId');
  if (typeof publicId !== 'string' || !UUID_RE.test(publicId)) return null;
  const row = await db('orders')
    .select('id')
    .where({ public_id: publicId.toLowerCase(), user_id: uid })
    .first();
  return row ? loadOrder(db, row.id) : null;
}

/**
 * What the signed-in user may see: staff and admins see any order, customers only their own.
 * Someone else's order looks exactly like a missing one (null), so ids can't be probed.
 */
async function findOrderForViewer(publicId, viewer) {
  return isStaff(viewer) ? getOrderByPublicId(publicId) : getOrderForUser(publicId, viewer.id);
}

/** "My orders", newest first (headers only). */
async function listOrdersForUser(userId, { limit = 20, offset = 0 } = {}) {
  const uid = toPositiveId(userId, 'userId');
  const size = Number.isSafeInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 20;
  return db('orders')
    .where({ user_id: uid })
    .orderBy([{ column: 'created_at', order: 'desc' }, { column: 'id', order: 'desc' }])
    .limit(size)
    .offset(Number.isSafeInteger(offset) && offset > 0 ? offset : 0);
}

/**
 * Queued orders, highest priority first, then oldest. MySQL is the source of truth for the
 * queue: use this to re-add jobs if Redis lost them (the deterministic jobId makes re-adding
 * an existing job a no-op).
 */
async function listQueuedOrders({ limit = 500 } = {}) {
  return db('orders')
    .select('id', 'public_id', 'priority_score', 'confirmed_at', 'created_at')
    .where({ status: 'queued' })
    .orderBy([{ column: 'priority_score', order: 'desc' }, { column: 'created_at', order: 'asc' }])
    .limit(limit);
}

// ---------------------------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------------------------

/**
 * Checkout: validate, price, reserve stock and create a `pending` order, all in one transaction.
 *
 * Lock order (the same in every write path, which is what prevents deadlocks):
 *   products (shared, ascending id) -> new order row -> inventory (exclusive, ascending id)
 *
 * Errors: ValidationError, NotFoundError (user), ProductUnavailableError, OutOfStockError
 * (details lists each short product with what is still available).
 *
 * @returns {Promise<{ order: object, replayed: boolean }>} replayed = true when idempotencyKey
 *   matched an existing order for this user (the request body is then ignored).
 */
async function placeOrder({
  userId,
  items,
  idempotencyKey = null,
  shippingCents = 0,
  taxCents = 0,
  holdSeconds = RESERVATION_HOLD_SECONDS,
  applyDiscounts = noDiscounts,
}) {
  const uid = toPositiveId(userId, 'userId');
  const lines = normalizeItems(items);
  const key = normalizeIdempotencyKey(idempotencyKey);
  assertNonNegativeInt(shippingCents, 'shippingCents');
  assertNonNegativeInt(taxCents, 'taxCents');
  if (!Number.isSafeInteger(holdSeconds) || holdSeconds < 1 || holdSeconds > MAX_HOLD_SECONDS) {
    throw new ValidationError(`holdSeconds must be between 1 and ${MAX_HOLD_SECONDS}`);
  }

  // Fast path for a retried request (double click, network retry).
  if (key) {
    const existing = await findOrderByIdempotencyKey(uid, key);
    if (existing) return { order: existing, replayed: true };
  }

  try {
    const order = await withTransaction(async (trx) => {
      const user = await trx('users')
        .select('id', 'vip_tier', 'vip_expires_at', 'deleted_at')
        .where({ id: uid })
        .first();
      if (!user || user.deleted_at) throw new NotFoundError('User not found');

      const productIds = lines.map((line) => line.productId);

      // 1) Shared locks on the products: the price charged can't change mid-checkout, and the
      //    order_items foreign-key checks below need no new lock.
      const products = await trx('products')
        .select('id', 'sku', 'name', 'price_cents', 'is_active')
        .whereIn('id', productIds)
        .orderBy('id')
        .forShare();
      const productsById = new Map(products.map((p) => [p.id, p]));
      const unavailable = productIds.filter((id) => !productsById.get(id)?.is_active);
      if (unavailable.length > 0) throw new ProductUnavailableError(unavailable);

      // 2) Price the cart. No stock rows are locked yet.
      const priced = await priceCart({ user, lines, productsById, shippingCents, taxCents, applyDiscounts });

      // 3) Order header. A duplicate idempotency key fails here, before stock is touched.
      const [orderId] = await trx('orders').insert({
        public_id: crypto.randomUUID(),
        user_id: uid,
        idempotency_key: key,
        status: 'pending',
        currency: STORE_CURRENCY,
        subtotal_cents: priced.subtotalCents,
        discount_cents: priced.orderDiscountCents,
        shipping_cents: shippingCents,
        tax_cents: taxCents,
        total_cents: priced.totalCents,
        applied_discounts: priced.applied.length > 0 ? JSON.stringify(priced.applied) : null,
        priority_score: computePriorityScore({ user }),
        // DB clock, the same one the expiry sweeper compares against.
        reservation_expires_at: trx.raw('CURRENT_TIMESTAMP(3) + INTERVAL ? SECOND', [holdSeconds]),
      });

      // 4) Exclusive locks on the stock rows. Concurrent checkouts of the same product queue up
      //    here and run this section one at a time; each sees the previous one's reservation.
      const stockRows = await trx('inventory')
        .select('product_id', 'on_hand', 'reserved')
        .whereIn('product_id', productIds)
        .orderBy('product_id')
        .forUpdate();
      const stockById = new Map(stockRows.map((row) => [row.product_id, row]));
      const shortages = [];
      for (const line of lines) {
        const row = stockById.get(line.productId);
        const available = row ? row.on_hand - row.reserved : 0;
        if (available < line.quantity) {
          shortages.push({
            productId: line.productId,
            sku: productsById.get(line.productId).sku,
            requested: line.quantity,
            available,
          });
        }
      }
      if (shortages.length > 0) throw new OutOfStockError(shortages);

      // 5) Reserve. The WHERE re-checks availability (second guard) and the CHECK constraint
      //    reserved <= on_hand backs it up (third guard), so even a refactor that drops the
      //    lock above cannot oversell.
      for (const line of lines) {
        const updated = await trx('inventory')
          .where({ product_id: line.productId })
          .andWhereRaw('on_hand - reserved >= ?', [line.quantity])
          .increment('reserved', line.quantity);
        if (updated !== 1) {
          const row = await trx('inventory').select('available').where({ product_id: line.productId }).first();
          throw new OutOfStockError([{
            productId: line.productId,
            sku: productsById.get(line.productId).sku,
            requested: line.quantity,
            available: row ? row.available : 0,
          }]);
        }
      }

      // 6) Lines. With the order's status, these rows are the reservation records.
      await trx('order_items').insert(priced.lines.map((line) => ({
        order_id: orderId,
        product_id: line.productId,
        sku: line.sku,
        product_name: line.name,
        unit_price_cents: line.unitPriceCents,
        quantity: line.quantity,
        discount_cents: line.discountCents,
        line_total_cents: line.lineTotalCents,
      })));

      return loadOrder(trx, orderId);
    });
    return { order, replayed: false };
  } catch (err) {
    // The same key submitted twice at once: the loser gets here after the winner commits.
    if (key && err.code === 'ER_DUP_ENTRY' && String(err.message).includes('uq_orders_user_idempotency')) {
      const existing = await findOrderByIdempotencyKey(uid, key);
      if (existing) return { order: existing, replayed: true };
    }
    throw err;
  }
}

/**
 * POST /api/orders/checkout. Everything that costs money is decided here, never by the client:
 * prices come from the locked product rows, discounts from the discount engine, shipping from
 * server config. The client only says which products and how many.
 */
async function checkout({ user, items, idempotencyKey = null }) {
  return placeOrder({
    userId: user.id,
    items,
    idempotencyKey,
    shippingCents: SHIPPING_FEE_CENTS,
    applyDiscounts: discountEngine,
  });
}

// ---------------------------------------------------------------------------------------------
// Status transitions. Each one locks the order row first (SELECT ... FOR UPDATE), so concurrent
// calls on the same order run one after another and see each other's result. That is what makes
// them idempotent and stops stock being released or deducted twice.
// ---------------------------------------------------------------------------------------------

async function lockOrder(trx, orderId) {
  const order = await trx('orders').where({ id: orderId }).forUpdate().first();
  if (!order) throw new NotFoundError('Order not found');
  return order;
}

/** Apply `update(queryForRow, quantity)` to the order's stock rows in ascending product id. */
async function updateStockForOrder(trx, orderId, update) {
  const lines = await trx('order_items')
    .select('product_id', 'quantity')
    .where({ order_id: orderId })
    .orderBy('product_id');
  for (const line of lines) {
    await update(trx('inventory').where({ product_id: line.product_id }), line.quantity);
  }
}

const releaseReservation = (trx, orderId) =>
  updateStockForOrder(trx, orderId, (row, quantity) => row.decrement('reserved', quantity));

/**
 * Payment captured (or cash on delivery accepted): pending -> queued. The hold becomes firm.
 *
 * Idempotent: calling it again for a queued/processing/fulfilled order changes nothing, so
 * duplicate payment webhooks are harmless. A payment that arrives after the hold elapsed but
 * before the sweeper released it still wins, because the stock is still reserved.
 * Throws INVALID_ORDER_STATE for expired or cancelled orders: refund, or run checkout again.
 *
 * After it returns, add the BullMQ job whenever order.status === 'queued' (see README).
 */
async function confirmOrder(orderId) {
  const id = toPositiveId(orderId, 'orderId');
  return withTransaction(async (trx) => {
    const order = await lockOrder(trx, id);
    if (['queued', 'processing', 'fulfilled'].includes(order.status)) {
      return { order: await loadOrder(trx, id), changed: false };
    }
    if (order.status !== 'pending') throw new InvalidOrderStateError(order, 'confirm');
    await trx('orders').where({ id }).update({
      status: 'queued',
      confirmed_at: trx.fn.now(3),
      reservation_expires_at: null,
    });
    return { order: await loadOrder(trx, id), changed: true };
  });
}

/**
 * Fulfillment worker picked the job: queued -> processing.
 * Already processing or fulfilled: no change (job retries are harmless).
 * Throws INVALID_ORDER_STATE if the order was cancelled meanwhile: drop the job.
 */
async function startProcessing(orderId) {
  const id = toPositiveId(orderId, 'orderId');
  return withTransaction(async (trx) => {
    const order = await lockOrder(trx, id);
    if (order.status === 'processing' || order.status === 'fulfilled') {
      return { order: await loadOrder(trx, id), changed: false };
    }
    if (order.status !== 'queued') throw new InvalidOrderStateError(order, 'start processing');
    await trx('orders').where({ id }).update({
      status: 'processing',
      processing_started_at: trx.fn.now(3),
    });
    return { order: await loadOrder(trx, id), changed: true };
  });
}

/**
 * Shipped / handed over: processing -> fulfilled. The reservation becomes a real deduction:
 * on_hand and reserved both drop by each line's quantity, in the same transaction.
 * Idempotent: a second call never deducts stock again.
 */
async function fulfillOrder(orderId) {
  const id = toPositiveId(orderId, 'orderId');
  return withTransaction(async (trx) => {
    const order = await lockOrder(trx, id);
    if (order.status === 'fulfilled') return { order: await loadOrder(trx, id), changed: false };
    if (order.status !== 'processing') throw new InvalidOrderStateError(order, 'fulfill');
    await updateStockForOrder(trx, id, (row, quantity) => row.update({
      on_hand: trx.raw('on_hand - ?', [quantity]),
      reserved: trx.raw('reserved - ?', [quantity]),
    }));
    await trx('orders').where({ id }).update({ status: 'fulfilled', fulfilled_at: trx.fn.now(3) });
    return { order: await loadOrder(trx, id), changed: true };
  });
}

/**
 * pending | queued | processing -> cancelled, releasing the reserved stock.
 * Already cancelled or expired: no change. Fulfilled orders need a return flow instead.
 * `allowedStatuses` narrows which active statuses may be cancelled; it is checked under the
 * row lock, so a worker starting the order at the same moment can't slip past it.
 * A queued order's BullMQ job may still fire; startProcessing() will reject it.
 */
async function cancelOrder(orderId, { reason = 'cancelled', allowedStatuses = ACTIVE_STATUSES } = {}) {
  const id = toPositiveId(orderId, 'orderId');
  return withTransaction(async (trx) => {
    const order = await lockOrder(trx, id);
    if (order.status === 'cancelled' || order.status === 'expired') {
      return { order: await loadOrder(trx, id), changed: false };
    }
    if (!ACTIVE_STATUSES.includes(order.status) || !allowedStatuses.includes(order.status)) {
      throw new InvalidOrderStateError(order, 'cancel');
    }
    await releaseReservation(trx, id);
    await trx('orders').where({ id }).update({
      status: 'cancelled',
      cancelled_at: trx.fn.now(3),
      cancel_reason: String(reason).slice(0, 255),
    });
    return { order: await loadOrder(trx, id), changed: true };
  });
}

/**
 * POST /api/orders/:id/cancel. Customers may cancel their own order until a worker starts on
 * it (pending or queued); staff and admins may also cancel orders being processed.
 */
async function cancelOrderForViewer(publicId, viewer) {
  const order = await findOrderForViewer(publicId, viewer);
  if (!order) throw new NotFoundError('Order not found');
  const staff = isStaff(viewer);
  return cancelOrder(order.id, {
    reason: staff ? 'cancelled_by_staff' : 'cancelled_by_customer',
    allowedStatuses: staff ? ACTIVE_STATUSES : ['pending', 'queued'],
  });
}

/**
 * Release unpaid holds whose reservation_expires_at has passed: pending -> expired.
 *
 * Run it every minute (a BullMQ repeatable job fits). Running it on several workers at once is
 * safe: candidates are found without locks, then each order is re-checked under its row lock,
 * so an order confirmed a moment ago is skipped rather than expired.
 *
 * One failing order does not block the rest: they are all attempted, then an AggregateError
 * (with `.expired` set) is thrown so the job is marked failed and someone looks at it.
 *
 * @returns {Promise<number>} how many orders were expired
 */
async function expireStaleReservations({ limit = 200 } = {}) {
  const ids = await db('orders')
    .where({ status: 'pending' })
    .andWhere('reservation_expires_at', '<=', db.fn.now(3))
    .orderBy('reservation_expires_at')
    .limit(limit)
    .pluck('id');

  let expired = 0;
  const failures = [];
  for (const id of ids) {
    try {
      const changed = await withTransaction(async (trx) => {
        const order = await trx('orders')
          .select('id', 'status', trx.raw('reservation_expires_at <= CURRENT_TIMESTAMP(3) AS hold_elapsed'))
          .where({ id })
          .forUpdate()
          .first();
        if (!order || order.status !== 'pending' || !order.hold_elapsed) return false;
        await releaseReservation(trx, id);
        await trx('orders').where({ id }).update({
          status: 'expired',
          cancelled_at: trx.fn.now(3),
          cancel_reason: 'reservation_expired',
        });
        return true;
      });
      if (changed) expired += 1;
    } catch (err) {
      failures.push(err);
    }
  }

  if (failures.length > 0) {
    const error = new AggregateError(failures, `Expired ${expired} orders; ${failures.length} failed`);
    error.expired = expired;
    throw error;
  }
  return expired;
}

// ---------------------------------------------------------------------------------------------
// Health check and serialisation
// ---------------------------------------------------------------------------------------------

/**
 * Invariant check: inventory.reserved must equal the quantity held by active orders.
 * Returns the products where they differ; an empty array means healthy. It is one consistent
 * read (no locks), cheap enough for a nightly job or a health endpoint.
 */
async function findReservationDrift() {
  const [rows] = await db.raw(`
    SELECT i.product_id, i.reserved, COALESCE(h.held, 0) AS held_by_active_orders
    FROM inventory i
    LEFT JOIN (
      SELECT oi.product_id, CAST(SUM(oi.quantity) AS SIGNED) AS held
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.status IN ('pending', 'queued', 'processing')
      GROUP BY oi.product_id
    ) h ON h.product_id = i.product_id
    WHERE i.reserved <> COALESCE(h.held, 0)
    ORDER BY i.product_id`);
  return rows;
}

/** JSON shape for the React app. The numeric id and user_id never leave the server. */
function serializeOrder(order) {
  return {
    id: order.public_id,
    status: order.status,
    currency: order.currency,
    subtotalCents: order.subtotal_cents,
    discountCents: order.discount_cents,
    shippingCents: order.shipping_cents,
    taxCents: order.tax_cents,
    totalCents: order.total_cents,
    appliedDiscounts: order.applied_discounts ?? [],
    reservationExpiresAt: order.reservation_expires_at,
    createdAt: order.created_at,
    confirmedAt: order.confirmed_at,
    fulfilledAt: order.fulfilled_at,
    cancelledAt: order.cancelled_at,
    items: (order.items ?? []).map((item) => ({
      productId: item.product_id,
      sku: item.sku,
      name: item.product_name,
      unitPriceCents: item.unit_price_cents,
      quantity: item.quantity,
      discountCents: item.discount_cents,
      lineTotalCents: item.line_total_cents,
    })),
  };
}

module.exports = {
  ACTIVE_STATUSES,
  checkout,
  placeOrder,
  confirmOrder,
  startProcessing,
  fulfillOrder,
  cancelOrder,
  cancelOrderForViewer,
  expireStaleReservations,
  getOrderById,
  getOrderByPublicId,
  getOrderForUser,
  findOrderForViewer,
  listOrdersForUser,
  listQueuedOrders,
  findReservationDrift,
  serializeOrder,
};
