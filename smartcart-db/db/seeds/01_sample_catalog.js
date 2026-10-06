'use strict';

/**
 * Sample catalog for local development and frontend work.
 * Adds products whose SKU is missing and never touches existing rows or stock, so it is safe to
 * re-run (resetting stock could break reserved <= on_hand for open orders).
 * Users are not seeded: they are created on first sign-in through upsertUserFromFirebase().
 */
const SAMPLE_PRODUCTS = [
  { sku: 'SC-MUG-001', name: 'SmartCart Ceramic Mug', price_cents: 29900, stock: 150 },
  { sku: 'SC-TEE-BLK-M', name: 'Classic Tee, Black, Medium', price_cents: 49900, stock: 80 },
  { sku: 'SC-BOTTLE-750', name: 'Insulated Bottle 750 ml', price_cents: 79900, stock: 60 },
  { sku: 'SC-EARBUDS-01', name: 'Wireless Earbuds', price_cents: 189900, stock: 40 },
  { sku: 'SC-KEYBOARD-75', name: '75% Mechanical Keyboard', price_cents: 349900, stock: 15 },
  // Low stock on purpose: handy for trying out concurrent checkouts.
  { sku: 'SC-TOTE-LTD', name: 'Limited Edition Tote', price_cents: 99900, stock: 5 },
];

exports.seed = async function seed(knex) {
  if (process.env.NODE_ENV === 'production') {
    console.log('Skipping the sample catalog: NODE_ENV is production.');
    return;
  }

  const existing = new Set(
    (await knex('products').select('sku')).map((row) => row.sku.toUpperCase()),
  );
  let added = 0;

  for (const { stock, ...product } of SAMPLE_PRODUCTS) {
    if (existing.has(product.sku.toUpperCase())) continue;
    await knex.transaction(async (trx) => {
      const [productId] = await trx('products').insert(product);
      await trx('inventory').insert({ product_id: productId, on_hand: stock });
    });
    added += 1;
  }

  console.log(`Sample catalog: ${added} added, ${SAMPLE_PRODUCTS.length - added} already present.`);
};
