'use strict';

/**
 * Discount engine entry point (flowchart step C1, json-rules-engine).
 *
 * checkout() passes this to placeOrder(), which calls it inside the checkout transaction with the
 * locked prices:
 *   input:  { user, lines: [{ productId, sku, name, quantity, unitPriceCents, grossCents }] }
 *   output: { lineDiscounts: { [productId]: cents }, orderDiscountCents: cents, applied: [...] }
 * `applied` is stored on the order (orders.applied_discounts) for audit and display. Amounts are
 * validated and the database CHECKs reject inconsistent totals.
 *
 * Keep it fast and side-effect free: it runs while product rows are share-locked and runs again
 * if the transaction is retried. Load and cache your rules outside, then only compute here.
 *
 * Until C1 lands, no discounts are applied.
 */
async function applyDiscounts() {
  return { lineDiscounts: {}, orderDiscountCents: 0, applied: [] };
}

module.exports = { applyDiscounts };
