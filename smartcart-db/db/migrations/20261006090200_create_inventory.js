'use strict';

/**
 * inventory: one row per product (1:1, product_id is the primary key).
 *
 * on_hand  = physical units in stock
 * reserved = units promised to orders that are pending, queued or processing
 * available = on_hand - reserved (generated)
 *
 * Checkout locks these rows with SELECT ... FOR UPDATE. The CHECK reserved <= on_hand is the
 * database's own guarantee against overselling, whatever code path writes to this table.
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('inventory', (t) => {
    t.engine('InnoDB');
    t.charset('utf8mb4');
    t.comment('Stock per product. Checkout locks these rows with SELECT ... FOR UPDATE.');

    t.bigInteger('product_id').unsigned().notNullable();
    t.integer('on_hand').notNullable().defaultTo(0).comment('Physical units in stock');
    t.integer('reserved').notNullable().defaultTo(0)
      .comment('Units held by pending, queued and processing orders');
    t.specificType('available', 'INT GENERATED ALWAYS AS (`on_hand` - `reserved`) VIRTUAL')
      .comment('on_hand - reserved: what checkout can still sell');
    t.datetime('updated_at', { precision: 3 }).notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)'));

    t.primary(['product_id']);

    t.check('on_hand >= 0', [], 'chk_inventory_on_hand_nonneg');
    t.check('reserved >= 0', [], 'chk_inventory_reserved_nonneg');
    t.check('reserved <= on_hand', [], 'chk_inventory_reserved_lte_on_hand');
  });

  await knex.schema.alterTable('inventory', (t) => {
    t.foreign('product_id', 'fk_inventory_product')
      .references('id').inTable('products')
      .onDelete('CASCADE').onUpdate('RESTRICT');
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('inventory');
};
