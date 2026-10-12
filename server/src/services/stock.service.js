'use strict';

const { db } = require('../db/knex');
const { ValidationError, NotFoundError, ConflictError } = require('./errors');
const { toPositiveId } = require('./validate');

const MAX_INT = 2_147_483_647; // MySQL INT

/** Current stock for one product, read straight from the inventory row (no cache). */
async function getStock(productId) {
  const id = toPositiveId(productId, 'productId');
  const row = await db({ i: 'inventory' })
    .join({ p: 'products' }, 'p.id', 'i.product_id')
    .select('i.product_id', 'p.sku', 'p.is_active', 'i.on_hand', 'i.reserved', 'i.available', 'i.updated_at')
    .where('i.product_id', id)
    .first();
  return row ?? null;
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
  return getStock(id);
}

/**
 * JSON shape for the React app. Shoppers get availability; staff also get the raw counts.
 */
function serializeStock(row, { includeCounts = false } = {}) {
  const stock = {
    productId: row.product_id,
    sku: row.sku,
    available: row.available,
    inStock: row.available > 0,
    updatedAt: row.updated_at,
  };
  if (includeCounts) {
    stock.onHand = row.on_hand;
    stock.reserved = row.reserved;
  }
  return stock;
}

module.exports = { getStock, adjustStock, serializeStock };
