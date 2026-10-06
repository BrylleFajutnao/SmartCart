'use strict';

/**
 * order_items: one line per product per order, with price and name snapshots so an order keeps
 * showing what was actually charged after the catalog changes.
 *
 * The lines of active orders (pending, queued, processing) ARE the stock reservations:
 * inventory.reserved is their running total, updated in the same transaction.
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('order_items', (t) => {
    t.engine('InnoDB');
    t.charset('utf8mb4');
    t.comment('Order lines. Lines of active orders are the reservations summed in inventory.reserved.');

    t.bigIncrements('id');
    t.bigInteger('order_id').unsigned().notNullable();
    t.bigInteger('product_id').unsigned().notNullable();
    t.string('sku', 64).notNullable().comment('Snapshot at checkout');
    t.string('product_name', 255).notNullable().comment('Snapshot at checkout');
    t.integer('unit_price_cents').notNullable().comment('Snapshot of products.price_cents at checkout');
    t.integer('quantity').notNullable();
    t.bigInteger('discount_cents').notNullable().defaultTo(0).comment('Line-level discounts');
    t.bigInteger('line_total_cents').notNullable()
      .comment('unit_price_cents * quantity - discount_cents');
    t.datetime('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));

    t.unique(['order_id', 'product_id'], { indexName: 'uq_order_items_order_product' });
    t.index(['product_id'], 'idx_order_items_product');

    t.check('quantity > 0', [], 'chk_order_items_quantity_pos');
    t.check('unit_price_cents >= 0 AND discount_cents >= 0', [], 'chk_order_items_amounts_nonneg');
    t.check('discount_cents <= unit_price_cents * quantity', [], 'chk_order_items_discount_lte_gross');
    t.check(
      'line_total_cents = unit_price_cents * quantity - discount_cents',
      [],
      'chk_order_items_total_formula',
    );
  });

  await knex.schema.alterTable('order_items', (t) => {
    t.foreign('order_id', 'fk_order_items_order')
      .references('id').inTable('orders')
      .onDelete('RESTRICT').onUpdate('RESTRICT');
    t.foreign('product_id', 'fk_order_items_product')
      .references('id').inTable('products')
      .onDelete('RESTRICT').onUpdate('RESTRICT');
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('order_items');
};
