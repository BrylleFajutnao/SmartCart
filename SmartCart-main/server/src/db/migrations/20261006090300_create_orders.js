'use strict';

/**
 * orders: order headers with the pricing summary, queue priority and fulfillment status.
 *
 * Status lifecycle (see docs/SCHEMA.md):
 *   pending -> queued -> processing -> fulfilled
 *   pending -> expired                        (unpaid hold timed out)
 *   pending | queued | processing -> cancelled
 * Orders in pending, queued or processing hold reserved stock.
 */
const ORDER_STATUSES = ['pending', 'queued', 'processing', 'fulfilled', 'cancelled', 'expired'];

exports.up = async function up(knex) {
  await knex.schema.createTable('orders', (t) => {
    t.engine('InnoDB');
    t.charset('utf8mb4');
    t.comment('Order headers: pricing summary, queue priority and fulfillment status.');

    t.bigIncrements('id');
    t.specificType('public_id', 'CHAR(36) CHARACTER SET ascii COLLATE ascii_bin').notNullable()
      .comment('Random UUID shown to clients instead of the numeric id');
    t.bigInteger('user_id').unsigned().notNullable();
    t.string('idempotency_key', 64).nullable().collate('utf8mb4_bin')
      .comment('Client-supplied per checkout attempt; a retried request returns the same order');
    t.enu('status', ORDER_STATUSES).notNullable().defaultTo('pending')
      .comment('Fulfillment lifecycle. pending, queued and processing hold reserved stock');
    t.specificType('currency', 'CHAR(3)').notNullable();

    // Pricing summary in minor units. total = subtotal - discount + shipping + tax (CHECK below).
    t.bigInteger('subtotal_cents').notNullable().comment('Sum of order_items.line_total_cents');
    t.bigInteger('discount_cents').notNullable().defaultTo(0).comment('Order-level discounts');
    t.bigInteger('shipping_cents').notNullable().defaultTo(0);
    t.bigInteger('tax_cents').notNullable().defaultTo(0)
      .comment('Tax added on top of prices. Leave 0 if prices are tax-inclusive');
    t.bigInteger('total_cents').notNullable();
    t.json('applied_discounts').nullable()
      .comment('Snapshot of the discount rules applied at checkout');

    t.integer('priority_score').notNullable().defaultTo(0)
      .comment('Higher = processed sooner. Mapped to a BullMQ priority in src/services/priority.js');

    t.datetime('reservation_expires_at', { precision: 3 }).nullable()
      .comment('When an unpaid hold is released. Set while pending, cleared on confirm');
    t.datetime('confirmed_at', { precision: 3 }).nullable();
    t.datetime('processing_started_at', { precision: 3 }).nullable();
    t.datetime('fulfilled_at', { precision: 3 }).nullable();
    t.datetime('cancelled_at', { precision: 3 }).nullable()
      .comment('Set for cancelled and expired orders');
    t.string('cancel_reason', 255).nullable();
    t.datetime('created_at', { precision: 3 }).notNullable().defaultTo(knex.fn.now(3));
    t.datetime('updated_at', { precision: 3 }).notNullable()
      .defaultTo(knex.raw('CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)'));

    t.unique(['public_id'], { indexName: 'uq_orders_public_id' });
    t.unique(['user_id', 'idempotency_key'], { indexName: 'uq_orders_user_idempotency' });
    t.index(['user_id', 'created_at'], 'idx_orders_user_created'); // "My orders", newest first
    t.index(['status', 'reservation_expires_at'], 'idx_orders_status_expiry'); // expiry sweeper

    t.check(
      'subtotal_cents >= 0 AND discount_cents >= 0 AND shipping_cents >= 0 AND tax_cents >= 0',
      [],
      'chk_orders_amounts_nonneg',
    );
    t.check('discount_cents <= subtotal_cents', [], 'chk_orders_discount_lte_subtotal');
    t.check(
      'total_cents = subtotal_cents - discount_cents + shipping_cents + tax_cents',
      [],
      'chk_orders_total_formula',
    );
    t.check(
      "status <> 'pending' OR reservation_expires_at IS NOT NULL",
      [],
      'chk_orders_pending_has_expiry',
    );
  });

  // Fulfillment queue view and Redis rebuild:
  //   WHERE status = 'queued' ORDER BY priority_score DESC, created_at
  // Knex cannot express a DESC key part, hence raw SQL.
  await knex.schema.raw(
    'ALTER TABLE `orders` ADD INDEX `idx_orders_queue` (`status`, `priority_score` DESC, `created_at`)',
  );

  await knex.schema.alterTable('orders', (t) => {
    t.foreign('user_id', 'fk_orders_user')
      .references('id').inTable('users')
      .onDelete('RESTRICT').onUpdate('RESTRICT');
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('orders');
};
