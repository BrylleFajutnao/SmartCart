'use strict';

const { db, withTransaction } = require('./db');
const { ValidationError, NotFoundError, ConflictError } = require('./errors');
const { toPositiveId, assertNonNegativeInt, assertString } = require('./validate');
const { STORE_CURRENCY } = require('./settings');

const MAX_INT = 2_147_483_647; // MySQL INT

const COLUMNS = [
  'p.id', 'p.sku', 'p.name', 'p.description', 'p.image_url', 'p.price_cents', 'p.is_active',
  'p.created_at', 'p.updated_at', 'i.on_hand', 'i.reserved', 'i.available',
];

function productQuery(conn = db) {
  return conn({ p: 'products' }).join({ i: 'inventory' }, 'i.product_id', 'p.id').select(COLUMNS);
}

function productFields({ name, description, imageUrl, priceCents, isActive }, { partial }) {
  const row = {};
  if (name !== undefined || !partial) row.name = assertString(name, 'name', { max: 255 }).trim();
  if (description !== undefined) {
    row.description = description === null
      ? null
      : assertString(description, 'description', { min: 0, max: 100_000 });
  }
  if (imageUrl !== undefined) {
    row.image_url = imageUrl === null ? null : assertString(imageUrl, 'imageUrl', { max: 1024 });
  }
  if (priceCents !== undefined || !partial) {
    assertNonNegativeInt(priceCents, 'priceCents');
    if (priceCents > MAX_INT) throw new ValidationError('priceCents is too large');
    row.price_cents = priceCents;
  }
  if (isActive !== undefined) {
    if (typeof isActive !== 'boolean') throw new ValidationError('isActive must be a boolean');
    row.is_active = isActive;
  }
  return row;
}

async function getProductById(productId, conn = db) {
  const id = toPositiveId(productId, 'productId');
  return (await productQuery(conn).where('p.id', id).first()) ?? null;
}

async function getProductBySku(sku) {
  if (typeof sku !== 'string' || sku.length === 0 || sku.length > 64) return null;
  return (await productQuery().where('p.sku', sku).first()) ?? null;
}

/**
 * Catalog page, newest first. Pass the returned nextCursor back to get the next page.
 * `available` is a snapshot for display; the authoritative check happens at checkout.
 */
async function listProducts({ includeInactive = false, limit = 24, cursor = null } = {}) {
  const size = Number.isSafeInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 24;
  const query = productQuery().orderBy('p.id', 'desc').limit(size + 1);
  if (!includeInactive) query.where('p.is_active', true);
  if (cursor !== null && cursor !== undefined) query.where('p.id', '<', toPositiveId(cursor, 'cursor'));
  const rows = await query;
  const items = rows.slice(0, size);
  return { items, nextCursor: rows.length > size ? items[items.length - 1].id : null };
}

/**
 * Create a product and its inventory row in one transaction.
 * initialStock is the product's starting ("base") stock and lands in inventory.on_hand.
 */
async function createProduct({
  sku,
  name,
  description = null,
  imageUrl = null,
  priceCents,
  initialStock = 0,
  isActive = true,
}) {
  const row = {
    sku: assertString(sku, 'sku', { max: 64 }).trim(),
    ...productFields({ name, description, imageUrl, priceCents, isActive }, { partial: false }),
  };
  assertNonNegativeInt(initialStock, 'initialStock');
  if (initialStock > MAX_INT) throw new ValidationError('initialStock is too large');

  try {
    return await withTransaction(async (trx) => {
      const [id] = await trx('products').insert(row);
      await trx('inventory').insert({ product_id: id, on_hand: initialStock });
      return getProductById(id, trx);
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY' && String(err.message).includes('uq_products_sku')) {
      throw new ConflictError(`SKU ${row.sku} already exists`, 'SKU_TAKEN');
    }
    throw err;
  }
}

/**
 * Change catalog fields (not the SKU). Existing orders keep their own price and name snapshots.
 * If you ever change a product and its stock in one transaction, write products first, then
 * inventory: the same order checkout locks them in.
 */
async function updateProduct(productId, changes = {}) {
  const id = toPositiveId(productId, 'productId');
  const patch = productFields(changes, { partial: true });
  if (Object.keys(patch).length === 0) throw new ValidationError('Nothing to update');
  const matched = await db('products').where({ id }).update(patch);
  if (matched === 0) throw new NotFoundError('Product not found');
  return getProductById(id);
}

/**
 * Restock (delta > 0) or write off (delta < 0) physical units.
 * The CHECK constraints refuse to take on_hand below zero or below what orders already reserved.
 */
async function adjustStock(productId, delta) {
  const id = toPositiveId(productId, 'productId');
  if (!Number.isSafeInteger(delta) || delta === 0 || Math.abs(delta) > MAX_INT) {
    throw new ValidationError('delta must be a non-zero integer');
  }
  let matched;
  try {
    matched = await db('inventory').where({ product_id: id }).increment('on_hand', delta);
  } catch (err) {
    if (err.code === 'ER_CHECK_CONSTRAINT_VIOLATED') {
      throw new ConflictError(
        'Stock cannot drop below zero or below units already reserved by orders',
        'STOCK_BELOW_RESERVED',
      );
    }
    if (err.code === 'ER_WARN_DATA_OUT_OF_RANGE') throw new ValidationError('Resulting stock is out of range');
    throw err;
  }
  if (matched === 0) throw new NotFoundError('Product not found');
  return getProductById(id);
}

/** JSON shape for the React app. */
function serializeProduct(p) {
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    description: p.description,
    imageUrl: p.image_url,
    priceCents: p.price_cents,
    currency: STORE_CURRENCY,
    available: p.available,
    inStock: p.available > 0,
    isActive: p.is_active,
  };
}

module.exports = {
  getProductById,
  getProductBySku,
  listProducts,
  createProduct,
  updateProduct,
  adjustStock,
  serializeProduct,
};
