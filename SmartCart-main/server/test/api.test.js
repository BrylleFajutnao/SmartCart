'use strict';

/*
 * HTTP tests: every endpoint through the real Express app, middleware, services and MySQL.
 * Only the Firebase check is stubbed. A test "token" is base64url JSON claims; the stub
 * verifier accepts it and fails the same way Firebase Admin does (auth/... error codes).
 */
process.env.SHIPPING_FEE_CENTS = '4900'; // before the services read their settings
process.env.CORS_ORIGINS = 'http://localhost:5173';

const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const {
  sc,
  db,
  migrateFresh,
  clearTables,
  makeUser,
  makeProduct,
  stockOf,
  countRows,
  assertNoDrift,
} = require('./helpers');
const { createApp } = require('../src/app');
const { STORE_CURRENCY } = require('../src/services/settings');

// ---------------------------------------------------------------------------------------------
// Firebase stub and HTTP client
// ---------------------------------------------------------------------------------------------

const tokenFor = (uid, claims = {}) =>
  Buffer.from(JSON.stringify({ uid, email: `${uid}@example.test`, name: uid, ...claims })).toString('base64url');

const authError = (code, message) => Object.assign(new Error(message), { code });

async function stubVerifyIdToken(token) {
  let claims;
  try {
    claims = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw authError('auth/argument-error', 'Decoding Firebase ID token failed');
  }
  if (typeof claims?.uid !== 'string') throw authError('auth/argument-error', 'Decoding Firebase ID token failed');
  if (claims.expired) throw authError('auth/id-token-expired', 'Firebase ID token has expired');
  if (claims.outage) throw authError('auth/internal-error', 'Error fetching public keys');
  return { ...claims, sub: claims.uid };
}

let server;
let baseUrl;

before(async () => {
  await migrateFresh();
  server = createApp({ verifyIdToken: stubVerifyIdToken, logRequests: false }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(clearTables);
after(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await db.destroy();
});

async function api(method, path, { token, body, headers = {} } = {}) {
  const init = { method, headers: { ...headers } };
  if (token) init.headers.authorization = `Bearer ${token}`;
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(baseUrl + path, init);
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

const checkout = (uid, items, headers) =>
  api('POST', '/api/orders/checkout', { token: tokenFor(uid), body: { items }, headers });

const pick = (obj, keys) => Object.fromEntries(keys.map((key) => [key, obj[key]]));

async function quietly(fn) {
  const original = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = original;
  }
}

// ---------------------------------------------------------------------------------------------
// App basics
// ---------------------------------------------------------------------------------------------

test('GET /health checks the database', async () => {
  const res = await api('GET', '/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok', db: 'up' });
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('unknown routes return a JSON 404', async () => {
  const res = await api('GET', '/api/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'NOT_FOUND');
});

test('CORS allows the configured React origin only', async () => {
  const preflight = await fetch(`${baseUrl}/api/orders/checkout`, {
    method: 'OPTIONS',
    headers: {
      origin: 'http://localhost:5173',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization,content-type,idempotency-key',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.match(preflight.headers.get('access-control-allow-headers'), /idempotency-key/i);

  const other = await fetch(`${baseUrl}/health`, { headers: { origin: 'https://elsewhere.example' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

// ---------------------------------------------------------------------------------------------
// Products and stock (public)
// ---------------------------------------------------------------------------------------------

test('GET /api/products pages through active products, newest first', async () => {
  const a = await makeProduct({ stock: 5, priceCents: 29_900 });
  const b = await makeProduct({ stock: 0 });
  await makeProduct({ stock: 9, isActive: false });
  const c = await makeProduct({ stock: 2 });

  const page1 = await api('GET', '/api/products?limit=2');
  assert.equal(page1.status, 200);
  assert.deepEqual(page1.body.items.map((p) => p.id), [c.id, b.id]);
  assert.equal(page1.body.nextCursor, b.id);
  assert.equal(page1.body.items[1].inStock, false);

  const page2 = await api('GET', `/api/products?limit=2&cursor=${page1.body.nextCursor}`);
  assert.deepEqual(page2.body.items, [{
    id: a.id,
    sku: a.sku,
    name: a.name,
    description: null,
    imageUrl: null,
    priceCents: 29_900,
    currency: STORE_CURRENCY,
    available: 5,
    inStock: true,
  }]);
  assert.equal(page2.body.nextCursor, null);

  for (const query of ['limit=0', 'limit=abc', 'cursor=-1']) {
    const res = await api('GET', `/api/products?${query}`);
    assert.equal(res.status, 400, query);
    assert.equal(res.body.error.code, 'VALIDATION_FAILED');
  }
});

test('GET /api/products/:id returns detail and hides inactive products', async () => {
  const product = await makeProduct({ stock: 3 });
  const hidden = await makeProduct({ stock: 3, isActive: false });

  const ok = await api('GET', `/api/products/${product.id}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.product.sku, product.sku);
  assert.equal((await api('GET', `/api/products/${hidden.id}`)).status, 404);
  assert.equal((await api('GET', '/api/products/999999')).status, 404);
  assert.equal((await api('GET', '/api/products/abc')).status, 400);
});

test('GET /api/stock/:productId is live and never cached', async () => {
  const product = await makeProduct({ stock: 4 });
  const user = await makeUser();
  await sc.placeOrder({ userId: user.id, items: [{ productId: product.id, quantity: 3 }] });

  const res = await api('GET', `/api/stock/${product.id}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(pick(res.body.stock, ['productId', 'sku', 'available', 'inStock']), {
    productId: product.id,
    sku: product.sku,
    available: 1,
    inStock: true,
  });
  assert.ok(!Number.isNaN(Date.parse(res.body.stock.updatedAt)));
  assert.equal(res.body.stock.onHand, undefined, 'raw counts are staff-only');
  assert.equal((await api('GET', '/api/stock/424242')).status, 404);
});

// ---------------------------------------------------------------------------------------------
// Auth and users
// ---------------------------------------------------------------------------------------------

test('auth: missing, malformed and expired tokens get 401; a Firebase outage is a 500', async () => {
  const missing = await api('GET', '/api/users/me');
  assert.equal(missing.status, 401);
  assert.equal(missing.body.error.code, 'UNAUTHENTICATED');

  const garbage = await api('GET', '/api/users/me', { token: 'not-a-token!' });
  assert.equal(garbage.status, 401);
  assert.equal(garbage.body.error.details.reason, 'argument-error');

  const expired = await api('GET', '/api/users/me', { token: tokenFor('alice', { expired: true }) });
  assert.equal(expired.status, 401);
  assert.equal(expired.body.error.details.reason, 'id-token-expired');

  const outage = await quietly(() => api('GET', '/api/users/me', { token: tokenFor('alice', { outage: true }) }));
  assert.equal(outage.status, 500);
  assert.equal(outage.body.error.code, 'INTERNAL');

  assert.equal(await countRows('users'), 0, 'rejected tokens create no users');
});

test('GET /api/users/me creates the profile on first sign-in and keeps it in sync', async () => {
  const first = await api('GET', '/api/users/me', { token: tokenFor('alice') });
  assert.equal(first.status, 200);
  assert.deepEqual(pick(first.body.user, ['firebaseUid', 'email', 'displayName', 'role', 'vipTier', 'vipActive']), {
    firebaseUid: 'alice',
    email: 'alice@example.test',
    displayName: 'alice',
    role: 'customer',
    vipTier: 'none',
    vipActive: false,
  });
  assert.equal(first.body.user.id, undefined, 'the numeric id stays on the server');

  const renamed = await api('GET', '/api/users/me', { token: tokenFor('alice', { name: 'Alice A.' }) });
  assert.equal(renamed.body.user.displayName, 'Alice A.');
  assert.equal(await countRows('users'), 1);

  const row = await db('users').where({ firebase_uid: 'alice' }).first();
  await sc.setVipStatus(row.id, { tier: 'gold' });
  const vip = await api('GET', '/api/users/me', { token: tokenFor('alice') });
  assert.equal(vip.body.user.vipTier, 'gold');
  assert.equal(vip.body.user.vipActive, true);

  await db('users').where({ id: row.id }).update({ deleted_at: db.fn.now(3) });
  const disabled = await api('GET', '/api/users/me', { token: tokenFor('alice') });
  assert.equal(disabled.status, 403);
  assert.equal(disabled.body.error.code, 'FORBIDDEN');
});

// ---------------------------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------------------------

test('POST /api/orders/checkout reserves stock and prices everything on the server', async () => {
  const product = await makeProduct({ stock: 5, priceCents: 25_000 });
  const res = await api('POST', '/api/orders/checkout', {
    token: tokenFor('bob'),
    // The client's prices and totals are ignored.
    body: { items: [{ productId: product.id, quantity: 2, priceCents: 1 }], totalCents: 1, shippingCents: 0 },
  });

  assert.equal(res.status, 201);
  const { order } = res.body;
  assert.equal(res.body.replayed, false);
  assert.equal(res.headers.get('location'), `/api/orders/${order.id}`);
  assert.match(order.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(order.status, 'pending');
  assert.equal(order.items[0].unitPriceCents, 25_000);
  assert.equal(order.subtotalCents, 50_000);
  assert.equal(order.shippingCents, 4_900);
  assert.equal(order.totalCents, 54_900);
  assert.ok(new Date(order.reservationExpiresAt) > new Date());
  assert.deepEqual(await stockOf(product.id), { on_hand: 5, reserved: 2, available: 3 });
  await assertNoDrift();
});

test('checkout with the same Idempotency-Key returns the same order', async () => {
  const product = await makeProduct({ stock: 5 });
  const headers = { 'idempotency-key': crypto.randomUUID() };
  const items = [{ productId: product.id, quantity: 1 }];

  const first = await checkout('carol', items, headers);
  const retry = await checkout('carol', items, headers);
  assert.equal(first.status, 201);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.replayed, true);
  assert.equal(retry.body.order.id, first.body.order.id);
  assert.equal((await stockOf(product.id)).reserved, 1);

  const otherUser = await checkout('dave', items, headers);
  assert.equal(otherUser.status, 201, 'keys are scoped per user');
  assert.notEqual(otherUser.body.order.id, first.body.order.id);
});

test('checkout errors: validation, malformed JSON, unavailable product, out of stock', async () => {
  const product = await makeProduct({ stock: 1 });
  const hidden = await makeProduct({ stock: 5, isActive: false });
  const token = tokenFor('erin');

  const cases = [
    [undefined, 400, 'VALIDATION_FAILED'],
    [{ items: [] }, 400, 'VALIDATION_FAILED'],
    [{ items: [{ productId: product.id, quantity: '2' }] }, 400, 'VALIDATION_FAILED'],
    ['{"items": [', 400, 'MALFORMED_JSON'],
    [{ items: [{ productId: hidden.id, quantity: 1 }] }, 409, 'PRODUCT_UNAVAILABLE'],
    [{ items: [{ productId: product.id, quantity: 2 }] }, 409, 'OUT_OF_STOCK'],
  ];
  for (const [body, status, code] of cases) {
    const res = await api('POST', '/api/orders/checkout', { token, body });
    assert.equal(res.status, status, JSON.stringify(body));
    assert.equal(res.body.error.code, code, JSON.stringify(body));
  }

  const short = await checkout('erin', [{ productId: product.id, quantity: 2 }]);
  assert.deepEqual(short.body.error.details, [
    { productId: product.id, sku: product.sku, requested: 2, available: 1 },
  ]);
  const anonymous = await api('POST', '/api/orders/checkout', { body: { items: [{ productId: product.id, quantity: 1 }] } });
  assert.equal(anonymous.status, 401);
  assert.equal(await countRows('orders'), 0);
});

test('30 concurrent HTTP checkouts for 5 units: exactly 5 succeed', async () => {
  const product = await makeProduct({ stock: 5 });
  const responses = await Promise.all(
    Array.from({ length: 30 }, (_, i) => checkout(`shopper-${i}`, [{ productId: product.id, quantity: 1 }])),
  );

  assert.equal(responses.filter((r) => r.status === 201).length, 5);
  const rejected = responses.filter((r) => r.status !== 201);
  assert.equal(rejected.length, 25);
  assert.ok(rejected.every((r) => r.status === 409 && r.body.error.code === 'OUT_OF_STOCK'));

  const stock = await api('GET', `/api/stock/${product.id}`);
  assert.equal(stock.body.stock.available, 0);
  assert.equal(stock.body.stock.inStock, false);
  await assertNoDrift();
});

// ---------------------------------------------------------------------------------------------
// Orders after checkout
// ---------------------------------------------------------------------------------------------

test('GET /api/orders/:id: owner and staff can read it, other customers get 404', async () => {
  const product = await makeProduct({ stock: 5 });
  const placed = await checkout('frank', [{ productId: product.id, quantity: 1 }]);
  const { id } = placed.body.order;

  const own = await api('GET', `/api/orders/${id}`, { token: tokenFor('frank') });
  assert.equal(own.status, 200);
  assert.deepEqual(own.body.order, placed.body.order);

  assert.equal((await api('GET', `/api/orders/${id}`, { token: tokenFor('grace') })).status, 404);
  await makeUser({ uid: 'heidi', role: 'staff' });
  assert.equal((await api('GET', `/api/orders/${id}`, { token: tokenFor('heidi') })).status, 200);
  assert.equal((await api('GET', '/api/orders/not-a-uuid', { token: tokenFor('frank') })).status, 404);
  assert.equal((await api('GET', `/api/orders/${id}`)).status, 401);
});

test('POST /api/orders/:id/cancel releases stock; customers cannot cancel once processing starts', async () => {
  const product = await makeProduct({ stock: 3 });
  const place = async (uid) => (await checkout(uid, [{ productId: product.id, quantity: 1 }])).body.order;

  const order = await place('ivan');
  assert.equal((await api('POST', `/api/orders/${order.id}/cancel`, { token: tokenFor('judy') })).status, 404);

  const cancelled = await api('POST', `/api/orders/${order.id}/cancel`, { token: tokenFor('ivan') });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.order.status, 'cancelled');
  assert.equal((await stockOf(product.id)).reserved, 0);
  const again = await api('POST', `/api/orders/${order.id}/cancel`, { token: tokenFor('ivan') });
  assert.equal(again.status, 200, 'cancelling twice is harmless');

  // Simulate the payment step and the fulfillment worker picking the order up.
  const second = await place('ivan');
  const row = await sc.getOrderByPublicId(second.id);
  await sc.confirmOrder(row.id);
  await sc.startProcessing(row.id);

  const refused = await api('POST', `/api/orders/${second.id}/cancel`, { token: tokenFor('ivan') });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, 'INVALID_ORDER_STATE');

  await makeUser({ uid: 'admin-1', role: 'admin' });
  const byAdmin = await api('POST', `/api/orders/${second.id}/cancel`, { token: tokenFor('admin-1') });
  assert.equal(byAdmin.status, 200);
  assert.equal(byAdmin.body.order.status, 'cancelled');
  assert.equal((await stockOf(product.id)).reserved, 0);
  await assertNoDrift();
});

test('POST /api/stock/:productId/adjust is staff-only and respects reservations', async () => {
  const product = await makeProduct({ stock: 2 });
  await checkout('ken', [{ productId: product.id, quantity: 2 }]);

  assert.equal((await api('POST', `/api/stock/${product.id}/adjust`, { body: { delta: 5 } })).status, 401);
  const customer = await api('POST', `/api/stock/${product.id}/adjust`, { token: tokenFor('ken'), body: { delta: 5 } });
  assert.equal(customer.status, 403);
  assert.equal(customer.body.error.code, 'FORBIDDEN');

  await makeUser({ uid: 'stock-admin', role: 'admin' });
  const admin = tokenFor('stock-admin');
  const restock = await api('POST', `/api/stock/${product.id}/adjust`, { token: admin, body: { delta: 5 } });
  assert.equal(restock.status, 200);
  assert.deepEqual(pick(restock.body.stock, ['onHand', 'reserved', 'available', 'inStock']), {
    onHand: 7,
    reserved: 2,
    available: 5,
    inStock: true,
  });

  const tooFar = await api('POST', `/api/stock/${product.id}/adjust`, { token: admin, body: { delta: -6 } });
  assert.equal(tooFar.status, 409);
  assert.equal(tooFar.body.error.code, 'STOCK_BELOW_RESERVED');
  assert.equal((await api('POST', `/api/stock/${product.id}/adjust`, { token: admin, body: { delta: 0 } })).status, 400);
  assert.equal((await api('POST', '/api/stock/999999/adjust', { token: admin, body: { delta: 1 } })).status, 404);
});
