'use strict';

/*
 * Shared setup for the integration tests. They use a real MySQL test database (DB_NAME_TEST,
 * default "<DB_NAME>_test"). Each test file rolls back and re-applies every migration there,
 * so the name must end in "_test". Files run one at a time (--test-concurrency=1).
 */
const path = require('node:path');
const assert = require('node:assert/strict');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

process.env.NODE_ENV = 'test';
const testDatabase = process.env.DB_NAME_TEST || `${process.env.DB_NAME || 'smartcart'}_test`;
if (!testDatabase.endsWith('_test')) {
  throw new Error(`Refusing to run tests against "${testDatabase}": the name must end in "_test".`);
}
process.env.DB_NAME = testDatabase; // before src/db/knex.js creates the pool

const { db, metrics } = require('../src/db/knex');

const sc = {
  db,
  metrics,
  ...require('../src/services/errors'),
  ...require('../src/services/users.service'),
  ...require('../src/services/products.service'),
  ...require('../src/services/stock.service'),
  ...require('../src/services/orders.service'),
  ...require('../src/services/priority'),
};

async function migrateFresh() {
  await db.migrate.rollback(undefined, true);
  await db.migrate.latest();
}

async function clearTables() {
  // Children first: every foreign key is RESTRICT except inventory -> products.
  for (const table of ['order_items', 'orders', 'inventory', 'products', 'users']) {
    await db(table).del();
  }
}

let seq = 0;
const nextSeq = () => {
  seq += 1;
  return seq;
};

/** Creates a user the same way the auth middleware does (Firebase upsert). */
async function makeUser({ vipTier, role, uid } = {}) {
  const n = nextSeq();
  let user = await sc.upsertUserFromFirebase({
    uid: uid ?? `test-uid-${n}`,
    email: `user${n}@example.test`,
    name: `Test User ${n}`,
  });
  if (vipTier) user = await sc.setVipStatus(user.id, { tier: vipTier });
  if (role) user = await sc.setUserRole(user.id, role);
  return user;
}

async function makeProduct({ stock, priceCents = 10_000, isActive = true }) {
  const n = nextSeq();
  return sc.createProduct({
    sku: `TEST-${n}`,
    name: `Test Product ${n}`,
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

module.exports = {
  sc,
  db,
  metrics,
  migrateFresh,
  clearTables,
  nextSeq,
  makeUser,
  makeProduct,
  stockOf,
  orderStatus,
  countRows,
  assertNoDrift,
  isCode,
};
