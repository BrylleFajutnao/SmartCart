'use strict';

/**
 * products: the catalog. Stock is deliberately NOT stored here (see inventory), so there is one
 * source of truth for stock and checkout locks never block catalog edits.
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('products', (t) => {
    t.engine('InnoDB');
    t.charset('utf8mb4');
    t.comment('Catalog items. Stock lives in inventory, not here.');

    t.bigIncrements('id');
    t.string('sku', 64).notNullable();
    t.string('name', 255).notNullable();
    t.text('description', 'mediumtext').nullable();
    t.string('image_url', 1024).nullable();
    t.integer('price_cents').notNullable()
      .comment('Current unit price in minor units (centavos for PHP)');
    t.boolean('is_active').notNullable().defaultTo(true)
      .comment('Hide from the catalog without deleting. Products that appear in orders cannot be deleted');
    t.datetime('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
    t.datetime('updated_at', { precision: 3 }).notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)'));

    t.unique(['sku'], { indexName: 'uq_products_sku' });
    // InnoDB appends the primary key, so this is effectively (is_active, id): catalog keyset paging.
    t.index(['is_active'], 'idx_products_active');

    t.check('price_cents >= 0', [], 'chk_products_price_nonneg');
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('products');
};
