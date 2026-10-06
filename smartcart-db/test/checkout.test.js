'use strict';

/*
 * Integration tests against a real MySQL test database (DB_NAME_TEST, default "<DB_NAME>_test").
 * Every run rolls back and re-applies all migrations there, so the name must end in "_test".
 */
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

require('../db/config'); // loads .env
const testDatabase = process.env.DB_NAME_TEST || `${process.env.DB_NAME || 'smartcart'}_test`;
if (!testDatabase.endsWith('_test')) {
  throw new Error(`Refusing to run tests against "${testDatabase}": the name must end in "_test".`);
}
process.env.DB_NAME = testDatabase; // before src/db.js creates the pool

const sc = require('../src');
const { db, metrics } = sc;

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

let seq = 0;

async function makeUser({ vipTier } = {}) {
  seq += 1;
  const user = await sc.upsertUserFromFirebase({
    uid: `test-uid-${seq}`,
    email: `user${seq}@example.test`,
    name: `Test User ${seq}`,
  });
  return vipTier ? sc.setVipStatus(user.id, { tier: vipTier }) : user;
}

async function makeProduct({ stock, priceCents = 10_000, isActive = true }) {
  seq += 1;
  return sc.createProduct({
    sku: `TEST-${seq}`,
    name: `Test Product ${seq}`,
    priceCents,
    initialStock: stock,
    isActive,
  });
}

async function stockOf(productId) {
  const row = await db('inventory').where({ product_id: productId }).first();
  return { on_hand: row.on_hand, reserved: row.reserved, available: row.available };
}

const orderStatus = async (id) => (await db('orders').where({ id }).first()).status;
const countRows = async (table) => Number((await db(table).count({ n: '*' }))[0].n);

async function assertNoDrift() {
  assert.deepEqual(await sc.findReservationDrift(), [], 'inventory.reserved matches active orders');
}

const isCode = (code) => (err) => err.code === code;

// ---------------------------------------------------------------------------------------------

before(async () => {
  await db.migrate.rollback(undefined, true);
  await db.migrate.latest();
});

beforeEach(async () => {
  // Children first: every foreign key is RESTRICT except inventory -> products.
  for (const table of ['order_items', 'orders', 'inventory', 'products', 'users']) {
    await db(table).del();
  }
});

after(async () => {
  await db.destroy();
});

// ---------------------------------------------------------------------------------------------
// Concurrency
// ---------------------------------------------------------------------------------------------

test('never oversells a hot product: 60 concurrent checkouts for 10 units', async () => {
  const product = await makeProduct({ stock: 10 });
  const users = await Promise.all(Array.from({ length: 60 }, () => makeUser()));

  const results = await Promise.allSettled(
    users.map((user) => sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity: 1 }] })),
  );

  const succeeded = results.filter((r) => r.status === 'fulfilled');
  const failed = results.filter((r) => r.status === 'rejected');
  assert.equal(succeeded.length, 10);
  assert.equal(failed.length, 50);
  for (const { reason } of failed) assert.ok(reason instanceof sc.OutOfStockError, reason.message);
  assert.deepEqual(await stockOf(product.id), { on_hand: 10, reserved: 10, available: 0 });
  assert.equal(await countRows('orders'), 10);
  await assertNoDrift();
});

test('mixed quantities: reserved equals exactly what the successful orders asked for', async () => {
  const product = await makeProduct({ stock: 25 });
  const user = await makeUser();
  const quantities = Array.from({ length: 40 }, (_, i) => (i % 3) + 1); // demand: 80 units

  const results = await Promise.allSettled(
    quantities.map((quantity) => sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity }] })),
  );

  const reservedByOrders = results
    .filter((r) => r.status === 'fulfilled')
    .reduce((sum, r) => sum + r.value.order.items[0].quantity, 0);
  const stock = await stockOf(product.id);
  assert.equal(stock.reserved, reservedByOrders);
  assert.ok(stock.reserved <= 25, 'never more than on_hand');
  assert.ok(stock.reserved >= 23, 'at most 2 units left unsold once requests start failing');
  for (const r of results.filter((x) => x.status === 'rejected')) {
    assert.ok(r.reason instanceof sc.OutOfStockError, r.reason.message);
  }
  await assertNoDrift();
});

test('carts with the same products in opposite order do not deadlock', async () => {
  const a = await makeProduct({ stock: 100 });
  const b = await makeProduct({ stock: 100 });
  const user = await makeUser();
  const retriesBefore = metrics.transactionRetries;

  const results = await Promise.allSettled(
    Array.from({ length: 40 }, (_, i) => sc.placeOrder({
      userId: user.id,
      items: i % 2 === 0
        ? [{ productId: a.id, quantity: 1 }, { productId: b.id, quantity: 2 }]
        : [{ productId: b.id, quantity: 2 }, { productId: a.id, quantity: 1 }],
    })),
  );

  assert.deepEqual(results.filter((r) => r.status === 'rejected').map((r) => r.reason.message), []);
  assert.equal(metrics.transactionRetries - retriesBefore, 0, 'no deadlock or lock-wait retries');
  assert.equal((await stockOf(a.id)).reserved, 40);
  assert.equal((await stockOf(b.id)).reserved, 80);
  await assertNoDrift();
});

test('the same idempotency key creates one order and reserves stock once', async () => {
  const product = await makeProduct({ stock: 50 });
  const user = await makeUser();
  const idempotencyKey = crypto.randomUUID();

  const results = await Promise.all(Array.from({ length: 8 }, () => sc.placeOrder({
    userId: user.id,
    items: [{ productId: product.id, quantity: 3 }],
    idempotencyKey,
  })));

  assert.equal(new Set(results.map((r) => r.order.public_id)).size, 1);
  assert.equal(results.filter((r) => !r.replayed).length, 1);
  assert.equal(await countRows('orders'), 1);
  assert.equal((await stockOf(product.id)).reserved, 3);
  await assertNoDrift();
});

// ---------------------------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------------------------

test('confirm -> processing -> fulfil turns the reservation into a deduction, idempotently', async () => {
  const product = await makeProduct({ stock: 5, priceCents: 25_000 });
  const user = await makeUser({ vipTier: 'gold' });

  const { order } = await sc.placeOrder({
    userId: user.id,
    items: [{ productId: product.id, quantity: 2 }],
    shippingCents: 5_000,
  });
  assert.equal(order.status, 'pending');
  assert.equal(order.priority_score, 200);
  assert.equal(order.subtotal_cents, 50_000);
  assert.equal(order.total_cents, 55_000);
  assert.ok(order.reservation_expires_at instanceof Date);
  assert.deepEqual(await stockOf(product.id), { on_hand: 5, reserved: 2, available: 3 });

  const confirmed = await sc.confirmOrder(order.id);
  assert.equal(confirmed.changed, true);
  assert.equal(confirmed.order.status, 'queued');
  assert.equal(confirmed.order.reservation_expires_at, null);
  assert.equal((await sc.confirmOrder(order.id)).changed, false, 'duplicate webhook is a no-op');

  assert.equal((await sc.startProcessing(order.id)).order.status, 'processing');
  assert.equal((await sc.startProcessing(order.id)).changed, false, 'job retry is a no-op');

  const fulfilled = await sc.fulfillOrder(order.id);
  assert.equal(fulfilled.order.status, 'fulfilled');
  assert.deepEqual(await stockOf(product.id), { on_hand: 3, reserved: 0, available: 3 });

  assert.equal((await sc.fulfillOrder(order.id)).changed, false);
  assert.deepEqual(await stockOf(product.id), { on_hand: 3, reserved: 0, available: 3 }, 'not deducted twice');

  const json = sc.serializeOrder(fulfilled.order);
  assert.equal(json.id, order.public_id);
  assert.equal(json.items[0].quantity, 2);
  assert.ok(!('user_id' in json) && !('userId' in json));
  await assertNoDrift();
});

test('cancel releases stock, is idempotent, and refuses fulfilled orders', async () => {
  const product = await makeProduct({ stock: 4 });
  const user = await makeUser();

  const { order } = await sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity: 4 }] });
  await assert.rejects(
    sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity: 1 }] }),
    (err) => err instanceof sc.OutOfStockError && err.details[0].available === 0,
  );

  const cancelled = await sc.cancelOrder(order.id, { reason: 'customer_request' });
  assert.equal(cancelled.order.status, 'cancelled');
  assert.equal(cancelled.order.cancel_reason, 'customer_request');
  assert.equal((await sc.cancelOrder(order.id)).changed, false);
  assert.deepEqual(await stockOf(product.id), { on_hand: 4, reserved: 0, available: 4 });
  await assert.rejects(sc.startProcessing(order.id), isCode('INVALID_ORDER_STATE'));

  const second = (await sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity: 1 }] })).order;
  await sc.confirmOrder(second.id);
  await sc.startProcessing(second.id);
  await sc.fulfillOrder(second.id);
  await assert.rejects(sc.cancelOrder(second.id), isCode('INVALID_ORDER_STATE'));
  await assertNoDrift();
});

test('the sweeper expires only stale holds and races safely with a late payment', async () => {
  const product = await makeProduct({ stock: 10 });
  const user = await makeUser();
  const place = async () => (await sc.placeOrder({
    userId: user.id,
    items: [{ productId: product.id, quantity: 2 }],
  })).order;

  const fresh = await place();
  const stale = await place();
  const raced = await place();
  await db('orders')
    .whereIn('id', [stale.id, raced.id])
    .update({ reservation_expires_at: db.raw('CURRENT_TIMESTAMP(3) - INTERVAL 1 MINUTE') });

  // The payment webhook for `raced` lands while the sweeper runs: exactly one of them wins.
  const [payment, sweep] = await Promise.allSettled([
    sc.confirmOrder(raced.id),
    sc.expireStaleReservations(),
  ]);
  assert.equal(sweep.status, 'fulfilled');
  const racedStatus = await orderStatus(raced.id);
  if (racedStatus === 'queued') {
    assert.equal(payment.status, 'fulfilled');
    assert.equal(sweep.value, 1);
  } else {
    assert.equal(racedStatus, 'expired');
    assert.equal(payment.status, 'rejected');
    assert.equal(payment.reason.code, 'INVALID_ORDER_STATE');
    assert.equal(sweep.value, 2);
  }

  assert.equal(await orderStatus(stale.id), 'expired');
  assert.equal(await orderStatus(fresh.id), 'pending');
  assert.equal(await sc.expireStaleReservations(), 0, 'nothing left to expire');
  assert.equal((await stockOf(product.id)).reserved, racedStatus === 'queued' ? 4 : 2);
  await assertNoDrift();
});

test('one broken order does not stop the sweeper from releasing the others', async () => {
  const healthy = await makeProduct({ stock: 5 });
  const broken = await makeProduct({ stock: 5 });
  const user = await makeUser();
  const a = (await sc.placeOrder({ userId: user.id, items: [{ productId: healthy.id, quantity: 1 }] })).order;
  const b = (await sc.placeOrder({ userId: user.id, items: [{ productId: broken.id, quantity: 1 }] })).order;
  await db('orders')
    .whereIn('id', [a.id, b.id])
    .update({ reservation_expires_at: db.raw('CURRENT_TIMESTAMP(3) - INTERVAL 1 MINUTE') });
  // Simulated drift: releasing b would push reserved below zero, which the CHECK refuses.
  await db('inventory').where({ product_id: broken.id }).update({ reserved: 0 });

  await assert.rejects(
    sc.expireStaleReservations(),
    (err) => err instanceof AggregateError
      && err.expired === 1
      && err.errors[0].code === 'ER_CHECK_CONSTRAINT_VIOLATED',
  );
  assert.equal(await orderStatus(a.id), 'expired');
  assert.equal(await orderStatus(b.id), 'pending', 'rolled back; retried on the next run');
  assert.deepEqual((await sc.findReservationDrift()).map((r) => r.product_id), [broken.id]);
});

// ---------------------------------------------------------------------------------------------
// Database-level guarantees
// ---------------------------------------------------------------------------------------------

test('MySQL itself refuses an oversell, even when application code is bypassed', async () => {
  const product = await makeProduct({ stock: 3 });

  await assert.rejects(
    db('inventory').where({ product_id: product.id }).update({ reserved: 4 }),
    isCode('ER_CHECK_CONSTRAINT_VIOLATED'),
  );
  await assert.rejects(sc.adjustStock(product.id, -4), isCode('STOCK_BELOW_RESERVED'));

  const user = await makeUser();
  await sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity: 2 }] });
  await assert.rejects(sc.adjustStock(product.id, -2), isCode('STOCK_BELOW_RESERVED'));

  const restocked = await sc.adjustStock(product.id, 7);
  assert.equal(restocked.on_hand, 10);
  assert.equal(restocked.available, 8);
  await assertNoDrift();
});

test('pricing CHECKs reject inconsistent totals written outside the data layer', async () => {
  const user = await makeUser();
  await assert.rejects(
    db('orders').insert({
      public_id: crypto.randomUUID(),
      user_id: user.id,
      currency: 'PHP',
      subtotal_cents: 1_000,
      total_cents: 999, // should be 1000
      reservation_expires_at: new Date(Date.now() + 60_000),
    }),
    isCode('ER_CHECK_CONSTRAINT_VIOLATED'),
  );
  await assert.rejects(
    db('orders').insert({
      public_id: crypto.randomUUID(),
      user_id: user.id,
      currency: 'PHP',
      subtotal_cents: 1_000,
      total_cents: 1_000,
      // pending without an expiry would hold stock forever
    }),
    isCode('ER_CHECK_CONSTRAINT_VIOLATED'),
  );
});

test('timestamps are UTC regardless of the MySQL server time zone', async () => {
  const product = await makeProduct({ stock: 1 });
  const user = await makeUser();
  const startedAt = Date.now();

  const { order } = await sc.placeOrder({
    userId: user.id,
    items: [{ productId: product.id, quantity: 1 }],
    holdSeconds: 600,
  });

  assert.ok(
    Math.abs(order.created_at.getTime() - startedAt) < 5_000,
    `created_at ${order.created_at.toISOString()} should be about now`,
  );
  assert.equal(order.reservation_expires_at.getTime() - order.created_at.getTime(), 600_000);
});

// ---------------------------------------------------------------------------------------------
// Validation, users, discounts, priority
// ---------------------------------------------------------------------------------------------

test('checkout validation and catalog rules', async () => {
  const user = await makeUser();
  const inactive = await makeProduct({ stock: 5, isActive: false });
  const product = await makeProduct({ stock: 5 });

  await assert.rejects(
    sc.placeOrder({ userId: user.id, items: [{ productId: inactive.id, quantity: 1 }] }),
    sc.ProductUnavailableError,
  );
  await assert.rejects(sc.placeOrder({ userId: user.id, items: [] }), sc.ValidationError);
  await assert.rejects(
    sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity: 0 }] }),
    sc.ValidationError,
  );
  await assert.rejects(
    sc.placeOrder({ userId: 999_999, items: [{ productId: product.id, quantity: 1 }] }),
    sc.NotFoundError,
  );
  await assert.rejects(
    sc.createProduct({ sku: product.sku.toLowerCase(), name: 'Duplicate', priceCents: 100 }),
    isCode('SKU_TAKEN'),
    'SKUs are unique regardless of case',
  );

  const { order } = await sc.placeOrder({
    userId: user.id,
    items: [{ productId: product.id, quantity: 1 }, { productId: product.id, quantity: 2 }],
  });
  assert.equal(order.items.length, 1, 'duplicate lines are merged');
  assert.equal(order.items[0].quantity, 3);

  assert.equal((await sc.getOrderForUser(order.public_id, user.id)).id, order.id);
  assert.equal(await sc.getOrderForUser(order.public_id, (await makeUser()).id), null, 'other users cannot see it');
  assert.equal(await sc.getOrderForUser('not-a-uuid', user.id), null);
  assert.equal((await sc.listOrdersForUser(user.id)).length, 1);

  const page = await sc.listProducts();
  assert.deepEqual(page.items.map((p) => p.id), [product.id], 'inactive products are hidden');
  assert.equal(page.items[0].is_active, true, 'TINYINT(1) comes back as a boolean');
  assert.equal(sc.serializeProduct(page.items[0]).available, 2);
  await assertNoDrift();
});

test('users: Firebase upsert, roles and VIP expiry', async () => {
  const first = await sc.upsertUserFromFirebase({ uid: 'AbC123', email: 'a@example.test' });
  const again = await sc.upsertUserFromFirebase({ uid: 'AbC123', email: 'a@example.test' });
  assert.equal(again.id, first.id);
  assert.equal(first.role, 'customer');

  const other = await sc.upsertUserFromFirebase({ uid: 'abc123' });
  assert.notEqual(other.id, first.id, 'Firebase UIDs are case-sensitive');

  const renamed = await sc.upsertUserFromFirebase({ uid: 'AbC123', email: 'b@example.test', name: 'B' });
  assert.equal(renamed.email, 'b@example.test');
  assert.equal(renamed.display_name, 'B');

  const racing = await Promise.all(Array.from({ length: 5 }, () => sc.upsertUserFromFirebase({ uid: 'new-user' })));
  assert.equal(new Set(racing.map((u) => u.id)).size, 1, 'concurrent first sign-ins create one row');

  assert.equal((await sc.setUserRole(first.id, 'admin')).role, 'admin');
  assert.equal((await sc.setUserRole(first.id, 'admin')).role, 'admin', 'same value is not "not found"');
  await assert.rejects(sc.setUserRole(first.id, 'root'), sc.ValidationError);

  const expiredVip = await sc.setVipStatus(first.id, { tier: 'platinum', expiresAt: new Date(Date.now() - 1_000) });
  assert.equal(sc.effectiveVipTier(expiredVip), 'none');
  assert.equal(sc.computePriorityScore({ user: expiredVip }), 0);
  const activeVip = await sc.setVipStatus(first.id, { tier: 'platinum', expiresAt: new Date(Date.now() + 86_400_000) });
  assert.equal(sc.computePriorityScore({ user: activeVip }), 300);
});

test('the discount hook is applied, validated and stored', async () => {
  const product = await makeProduct({ stock: 5, priceCents: 100_000 });
  const user = await makeUser();

  const { order } = await sc.placeOrder({
    userId: user.id,
    items: [{ productId: product.id, quantity: 2 }],
    shippingCents: 15_000,
    applyDiscounts: async ({ lines }) => ({
      lineDiscounts: { [lines[0].productId]: 20_000 },
      orderDiscountCents: 10_000,
      applied: [{ rule: 'TEST-PROMO', amountCents: 30_000 }],
    }),
  });
  assert.equal(order.items[0].line_total_cents, 180_000);
  assert.equal(order.subtotal_cents, 180_000);
  assert.equal(order.discount_cents, 10_000);
  assert.equal(order.total_cents, 185_000);
  assert.deepEqual(order.applied_discounts, [{ rule: 'TEST-PROMO', amountCents: 30_000 }]);

  await assert.rejects(
    sc.placeOrder({
      userId: user.id,
      items: [{ productId: product.id, quantity: 1 }],
      applyDiscounts: async () => ({ orderDiscountCents: 999_999_999 }),
    }),
    /invalid order discount/,
  );
  assert.equal((await stockOf(product.id)).reserved, 2, 'the failed attempt reserved nothing');
  await assertNoDrift();
});

test('priority mapping follows BullMQ semantics', async () => {
  assert.ok(sc.toBullmqPriority(300) < sc.toBullmqPriority(0), 'VIP runs first');
  assert.ok(sc.toBullmqPriority(0) >= 1, 'never 0, which BullMQ runs before everything');
  assert.equal(sc.toBullmqPriority(50_000_000), 1);
  assert.equal(sc.toBullmqPriority(-50_000_000), 2_097_151);
  assert.equal(sc.orderJobId(42), 'order-42');

  const product = await makeProduct({ stock: 10 });
  const regular = await makeUser();
  const vip = await makeUser({ vipTier: 'silver' });
  const r = (await sc.placeOrder({ userId: regular.id, items: [{ productId: product.id, quantity: 1 }] })).order;
  const v = (await sc.placeOrder({ userId: vip.id, items: [{ productId: product.id, quantity: 1 }] })).order;
  await sc.confirmOrder(r.id);
  await sc.confirmOrder(v.id);
  assert.deepEqual((await sc.listQueuedOrders()).map((o) => o.id), [v.id, r.id], 'VIP first, then oldest');
});
