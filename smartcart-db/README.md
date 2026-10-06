# SmartCart core database

MySQL 8 schema (Knex migrations) and a reservation-safe data layer for SmartCart: users mapped from Firebase, products, inventory with atomic stock reservation, and orders ready for priority queuing with BullMQ.

Schema, ERD and concurrency notes: **[docs/SCHEMA.md](docs/SCHEMA.md)**. Raw DDL for reference: [db/schema.sql](db/schema.sql).

## Requirements

- Node.js 22+
- MySQL 8.0.16+ (CHECK constraints are enforced from 8.0.16). 8.4 LTS recommended; `docker-compose.yml` runs it. XAMPP ships MariaDB, which this schema does not target.

## Quick start

```bash
cp .env.example .env     # set DB_PASSWORD and DB_ROOT_PASSWORD
docker compose up -d     # MySQL 8.4 on DB_PORT (default 3306; use 3307 if 3306 is taken)
npm install
npm run db:migrate
npm run db:seed          # optional: 6 sample products
npm test                 # 15 integration tests against smartcart_test
```

Using your own MySQL instead of Docker:

```sql
CREATE DATABASE smartcart      CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE smartcart_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'smartcart'@'%' IDENTIFIED BY 'change_me';
GRANT ALL PRIVILEGES ON smartcart.*      TO 'smartcart'@'%';
GRANT ALL PRIVILEGES ON smartcart_test.* TO 'smartcart'@'%';
```

First admin: sign in once through the app, then `UPDATE users SET role = 'admin' WHERE email = 'you@example.com';`

## Scripts

| Command | Does |
|---|---|
| `npm run db:migrate` | apply pending migrations |
| `npm run db:rollback` | undo the last batch |
| `npm run db:status` | list applied and pending migrations |
| `npm run db:make -- add_discount_rules` | new migration file |
| `npm run db:seed` | add the sample catalog (skips existing SKUs, never touches stock; skipped in production) |
| `npm run db:reset` | drop everything, migrate, seed (refuses when `NODE_ENV=production`) |
| `npm test` | integration tests; the test DB name must end in `_test` |

## Layout

```
db/config.js         Knex config: UTC sessions, lock-wait timeout, pool
db/migrations/       one migration per table
db/seeds/            sample catalog
db/schema.sql        generated DDL, reference only
src/db.js            pool + withTransaction() (retries deadlocks)
src/users.js         Firebase upsert, roles, VIP
src/products.js      catalog, createProduct (with base stock), adjustStock
src/orders.js        placeOrder, confirm/process/fulfil/cancel, expiry sweeper, drift check
src/priority.js      priority score and BullMQ mapping
test/                concurrency and lifecycle tests
```

## Using it from Express

```js
const admin = require('firebase-admin');
const sc = require('./smartcart-db/src'); // adjust the path

// Auth: verify the Firebase ID token, then map it to a users row (created on first sign-in)
async function requireUser(req, res, next) {
  let token;
  try {
    token = await admin.auth().verifyIdToken((req.get('Authorization') || '').replace(/^Bearer /, ''));
  } catch {
    return res.status(401).json({ error: 'UNAUTHENTICATED' });
  }
  try {
    req.user = await sc.upsertUserFromFirebase(token);
    next();
  } catch (err) {
    next(err);
  }
}

// Checkout. React sends Idempotency-Key: crypto.randomUUID() once per checkout attempt.
app.post('/api/orders', requireUser, async (req, res, next) => {
  try {
    const { order, replayed } = await sc.placeOrder({
      userId: req.user.id,
      items: req.body.items, // [{ productId, quantity }]
      idempotencyKey: req.get('Idempotency-Key'),
    });
    res.status(replayed ? 200 : 201).json(sc.serializeOrder(order));
  } catch (err) {
    next(err);
  }
});

// Data-layer errors carry a safe code, status and details (OUT_OF_STOCK lists what is left)
app.use((err, req, res, next) => {
  if (err instanceof sc.SmartCartError) {
    return res.status(err.httpStatus).json({ error: err.code, message: err.message, details: err.details });
  }
  console.error(err);
  res.status(500).json({ error: 'INTERNAL' });
});
```

Payment confirmed (webhook) and enqueue, after the transaction has committed:

```js
const { order } = await sc.confirmOrder(orderId);
if (order.status === 'queued') {
  await fulfillmentQueue.add('fulfil', { orderId: order.id }, {
    jobId: sc.orderJobId(order.id),                      // re-adding is a no-op
    priority: sc.toBullmqPriority(order.priority_score), // VIPs first
  });
}
```

Worker: `startProcessing(id)`, do the work, `fulfillOrder(id)`. Both are safe to retry. Schedule `sc.expireStaleReservations()` every minute (a BullMQ repeatable job) to release unpaid holds.

Money is integer minor units everywhere (`priceCents: 49900` = PHP 499.00); format it in React.
